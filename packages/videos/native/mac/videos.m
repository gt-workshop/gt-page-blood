// Plays films with the system's player. Only the main thread asks, and all times are in seconds.
#import <AVFoundation/AVFoundation.h>
#import <QuartzCore/QuartzCore.h>

@interface GTFilm : NSObject {
 @public
  AVPlayer *player;
  AVPlayerItemVideoOutput *output;
  NSArray *observers;
  // The picture that was given last. Whoever has it can read it until there is another one.
  CVPixelBufferRef shown;
  double speed;
  // Whether it runs, unless it has to wait, and whether somebody could hear it.
  BOOL runs, is_silent;
  // Where it goes next, and when to say that it is there, or 0. On the way it can show other parts.
  double goal, there_at;
  BOOL is_on_the_way, has_shown_some;
  // When the system could play it, and what was told of it since.
  double ready_at, time;
  BOOL is_turning, is_told, is_waiting, has_failed;
}
@property(atomic) BOOL is_over, is_broken;
@end
@implementation GTFilm
- (void)dealloc {
  for (id one in observers) [NSNotificationCenter.defaultCenter removeObserver:one];
  CVPixelBufferRelease(shown);
}
@end

static NSMutableDictionary<NSNumber *, GTFilm *> *films;
static uint64_t last_film;

// What the original's window does with the colors of a film: all of them become those of an ordinary screen.
static AVPlayerItemVideoOutput *new_output(void) {
  return [[AVPlayerItemVideoOutput alloc] initWithOutputSettings:@{
    AVVideoAllowWideColorKey : @NO,
    AVVideoColorPropertiesKey : @{
      AVVideoColorPrimariesKey : AVVideoColorPrimaries_ITU_R_709_2,
      AVVideoTransferFunctionKey : AVVideoTransferFunction_ITU_R_709_2,
      AVVideoYCbCrMatrixKey : AVVideoYCbCrMatrix_ITU_R_709_2,
    },
    (id)kCVPixelBufferPixelFormatTypeKey : @(kCVPixelFormatType_32BGRA),
    (id)kCVPixelBufferIOSurfacePropertiesKey : @{},
    (id)kCVPixelBufferMetalCompatibilityKey : @YES,
  }];
}
static id observe(NSNotificationName name, AVPlayerItem *item, void (^hear)(void)) {
  return [NSNotificationCenter.defaultCenter addObserverForName:name object:item queue:nil
                                                     usingBlock:^(__unused NSNotification *note) { hear(); }];
}

uint64_t gt_videos_open(const uint8_t *address, size_t size, uint32_t is_silent) {
  @autoreleasepool {
    NSString *text = [[NSString alloc] initWithBytes:address length:size encoding:NSUTF8StringEncoding];
    NSURL *url = text.length ? [NSURL URLWithString:text] : nil;
    if (!url) return 0;
    GTFilm *film = [GTFilm new];
    film->speed = 1;
    film->goal = NAN;
    film->is_silent = is_silent != 0;
    AVPlayerItem *item = [AVPlayerItem playerItemWithURL:url];
    film->output = new_output();
    [item addOutput:film->output];
    film->player = [AVPlayer playerWithPlayerItem:item];
    film->player.muted = film->is_silent;
    // It is seen in this window and nowhere else.
    film->player.allowsExternalPlayback = NO;
    __weak GTFilm *own = film;
    film->observers = @[
      observe(AVPlayerItemDidPlayToEndTimeNotification, item, ^{ own.is_over = YES; }),
      observe(AVPlayerItemFailedToPlayToEndTimeNotification, item, ^{ own.is_broken = YES; }),
    ];
    if (!films) films = [NSMutableDictionary dictionary];
    films[@(++last_film)] = film;
    return last_film;
  }
}
void gt_videos_close(uint64_t number) {
  @autoreleasepool {
    GTFilm *film = films[@(number)];
    if (!film) return;
    [film->player pause];
    [film->player replaceCurrentItemWithPlayerItem:nil];
    [films removeObjectForKey:@(number)];
  }
}

// How long the first picture and the one after a movement can take. Then it goes on without them. The second one is mostly
// there as soon as the system has come to a place, and if not, then soon after that.
static const double PATIENCE = 0.5, SOON = 0.1;

// Goes to one place after the other. Somebody who pulls the line of a film wants more of them than it can show.
static void go_on(GTFilm *film) {
  if (film->is_on_the_way || isnan(film->goal)) return;
  CMTime to = CMTimeMakeWithSeconds(film->goal, 60000);
  film->goal = NAN;
  film->is_on_the_way = YES;
  film->has_shown_some = NO;
  __weak GTFilm *own = film;
  [film->player seekToTime:to toleranceBefore:kCMTimeZero toleranceAfter:kCMTimeZero completionHandler:^(__unused BOOL is_there) {
    dispatch_async(dispatch_get_main_queue(), ^{
      GTFilm *there = own;
      if (!there) return;
      there->is_on_the_way = NO;
      there->there_at = CACurrentMediaTime() + (there->has_shown_some ? SOON : PATIENCE);
      go_on(there);
    });
  }];
}
enum { PLAY, PAUSE, SEEK, VOLUME, SPEED };
void gt_videos_tell(uint64_t number, uint32_t wish, double amount) {
  @autoreleasepool {
    GTFilm *film = films[@(number)];
    if (!film) return;
    switch (wish) {
      case PLAY: film->runs = YES; film.is_over = NO; film->player.rate = (float)film->speed; break;
      case PAUSE: film->runs = NO; [film->player pause]; break;
      case SEEK: film->goal = amount; go_on(film); break;
      case VOLUME: film->player.volume = (float)amount; break;
      case SPEED:
        film->speed = amount;
        if (film->runs) film->player.rate = (float)amount;
        break;
    }
  }
}

static BOOL has_track(AVPlayerItem *item, AVMediaType type) {
  for (AVPlayerItemTrack *track in item.tracks) if ([track.assetTrack.mediaType isEqualToString:type]) return YES;
  return NO;
}
// The part that is shown now.
static CMTime now_in(GTFilm *film) {
  return film->runs ? [film->output itemTimeForHostTime:CACurrentMediaTime()] : film->player.currentTime;
}
// The pictures of most films from phones lie on their side, and say so. This puts them upright.
static void turn(GTFilm *film, AVPlayerItem *item) {
  for (AVPlayerItemTrack *track in item.tracks) {
    AVAssetTrack *own = track.assetTrack;
    if (![own.mediaType isEqualToString:AVMediaTypeVideo] || CGAffineTransformIsIdentity(own.preferredTransform)) continue;
    film->is_turning = YES;
    [AVVideoComposition videoCompositionWithPropertiesOfAsset:item.asset
                                            completionHandler:^(AVVideoComposition *upright, __unused NSError *problem) {
      dispatch_async(dispatch_get_main_queue(), ^{
        item.videoComposition = upright;
        film->is_turning = NO;
      });
    }];
    return;
  }
}

enum { NOTHING, READY, AT, THERE, OVER, WAITING, FAILED };
static uint64_t news_of(GTFilm *film, double *out) {
  AVPlayerItem *item = film->player.currentItem;
  if (film.is_broken || item.status == AVPlayerItemStatusFailed) {
    if (film->has_failed) return NOTHING;
    film->has_failed = YES;
    return FAILED;
  }
  if (item.status != AVPlayerItemStatusReadyToPlay) return NOTHING;
  double now = CACurrentMediaTime();
  if (!film->is_told) {
    if (!film->ready_at) { film->ready_at = now; turn(film, item); }
    CGSize size = item.presentationSize;
    BOOL has_picture = size.width > 0 && !film->is_turning && [film->output hasNewPixelBufferForItemTime:now_in(film)];
    if (!has_picture && has_track(item, AVMediaTypeVideo) && now < film->ready_at + PATIENCE) return NOTHING;
    out[0] = CMTimeGetSeconds(item.duration);
    // One without an end is live.
    if (!isfinite(out[0])) { film.is_broken = YES; return NOTHING; }
    out[1] = size.width;
    out[2] = size.height;
    out[3] = has_track(item, AVMediaTypeAudio);
    film->is_told = YES;
    return READY;
  }
  if (film->there_at && !film->is_on_the_way && now >= film->there_at) { film->there_at = 0; return THERE; }
  BOOL is_waiting = film->runs && film->player.timeControlStatus == AVPlayerTimeControlStatusWaitingToPlayAtSpecifiedRate &&
      [film->player.reasonForWaitingToPlay isEqualToString:AVPlayerWaitingToMinimizeStallsReason];
  if (is_waiting != film->is_waiting) { film->is_waiting = is_waiting; out[0] = is_waiting; return WAITING; }
  if (film.is_over && film->runs) { film->runs = NO; return OVER; }
  double time = CMTimeGetSeconds(film->player.currentTime);
  if (time == film->time || film->is_on_the_way) return NOTHING;
  film->time = out[0] = time;
  return AT;
}
uint64_t gt_videos_news(uint64_t number, double *out, size_t room) {
  @autoreleasepool {
    GTFilm *film = films[@(number)];
    if (!film || room < 4) return NOTHING;
    // The system tells the main thread what it does. In a program without a window to be seen, nobody else lets it do that.
    if (film->is_silent) CFRunLoopRunInMode(kCFRunLoopDefaultMode, 0, true);
    return news_of(film, out);
  }
}

uint64_t gt_videos_picture(uint64_t number) {
  @autoreleasepool {
    GTFilm *film = films[@(number)];
    if (!film || !film->is_told) return 0;
    CMTime now = now_in(film);
    if (![film->output hasNewPixelBufferForItemTime:now]) return 0;
    CVPixelBufferRef next = [film->output copyPixelBufferForItemTime:now itemTimeForDisplay:NULL];
    if (!next) return 0;
    CVPixelBufferRelease(film->shown);
    film->shown = next;
    film->has_shown_some = YES;
    if (film->there_at) film->there_at = CACurrentMediaTime();
    return (uint64_t)(uintptr_t)next;
  }
}
