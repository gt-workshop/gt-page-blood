// Plays films with the system's player. Only the main thread asks, and all times are in seconds.
#import <AVFoundation/AVFoundation.h>
#import <AVKit/AVKit.h>
#import <Cocoa/Cocoa.h>
#import <QuartzCore/QuartzCore.h>

@interface GTFilm : NSObject <AVPictureInPictureControllerDelegate> {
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
  // What lets it float, the view that the system takes it from, and whether anybody was told that it floats.
  AVPictureInPictureController *floating;
  NSView *behind;
  BOOL is_afloat, is_told_afloat;
}
@property(atomic) BOOL is_over, is_broken;
@end

// Lets whoever waits for events look around. A film that floats can have something to say while nothing happens in its window.
static void wake(void) {
  [NSApp postEvent:[NSEvent otherEventWithType:NSEventTypeApplicationDefined location:NSZeroPoint modifierFlags:0 timestamp:0
                                  windowNumber:0 context:nil subtype:0 data1:0 data2:0] atStart:NO];
}

@implementation GTFilm
- (void)dealloc {
  for (id one in observers) [NSNotificationCenter.defaultCenter removeObserver:one];
  CVPixelBufferRelease(shown);
}
- (void)land {
  is_afloat = NO;
  floating.delegate = nil;
  floating = nil;
  [behind removeFromSuperview];
  behind = nil;
}
// The system's window has buttons of its own.
- (void)noticeRate { if (floating) wake(); }
- (void)pictureInPictureControllerDidStartPictureInPicture:(__unused AVPictureInPictureController *)own {
  is_afloat = YES;
  wake();
}
- (void)pictureInPictureControllerDidStopPictureInPicture:(__unused AVPictureInPictureController *)own {
  [self land];
  wake();
}
- (void)pictureInPictureController:(__unused AVPictureInPictureController *)own
    failedToStartPictureInPictureWithError:(__unused NSError *)problem {
  [self land];
}
// Somebody wants to have it back where it was, so they have to see that.
- (void)pictureInPictureController:(__unused AVPictureInPictureController *)own
    restoreUserInterfaceForPictureInPictureStopWithCompletionHandler:(void (^)(BOOL))done {
  [NSApp activateIgnoringOtherApps:YES];
  [behind.window makeKeyAndOrderFront:nil];
  done(YES);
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
static id observe(NSNotificationName name, id whose, void (^hear)(void)) {
  return [NSNotificationCenter.defaultCenter addObserverForName:name object:whose queue:nil
                                                     usingBlock:^(__unused NSNotification *note) { hear(); }];
}

// An address, or the path of a file.
static NSURL *url_of(const uint8_t *address, size_t size) {
  NSString *text = [[NSString alloc] initWithBytes:address length:size encoding:NSUTF8StringEncoding];
  return [text hasPrefix:@"/"] ? [NSURL fileURLWithPath:text] : text.length ? [NSURL URLWithString:text] : nil;
}

uint64_t gt_videos_open(const uint8_t *address, size_t size, uint32_t is_silent) {
  @autoreleasepool {
    NSURL *url = url_of(address, size);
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
      observe(AVPlayerRateDidChangeNotification, film->player, ^{ [own noticeRate]; }),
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
    [film->floating stopPictureInPicture];
    [film land];
    [film->player pause];
    [film->player replaceCurrentItemWithPlayerItem:nil];
    [films removeObjectForKey:@(number)];
  }
}

// The system puts the file into a folder of its own first, so nobody finds half of one.
void gt_videos_save(const uint8_t *address, size_t size, const uint8_t *path, size_t path_size) {
  @autoreleasepool {
    NSURL *from = url_of(address, size), *to = url_of(path, path_size);
    if (!from || !to.fileURL) return;
    [[NSURLSession.sharedSession downloadTaskWithURL:from completionHandler:^(NSURL *file, NSURLResponse *answer, __unused NSError *problem) {
      NSInteger status = [answer isKindOfClass:NSHTTPURLResponse.class] ? ((NSHTTPURLResponse *)answer).statusCode : 200;
      if (!file || status < 200 || status > 299) return;
      NSFileManager *files = NSFileManager.defaultManager;
      // The system lets nobody else read it.
      [files setAttributes:@{NSFilePosixPermissions : @0644} ofItemAtPath:file.path error:nil];
      [files removeItemAtURL:to error:nil];
      [files moveItemAtURL:file toURL:to error:nil];
    }] resume];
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

// Only who wants that waits until the system has found what it needs for it.
static Class floating_kind(void) {
  static Class kind;
  if (!kind) {
    [[NSBundle bundleWithPath:@"/System/Library/Frameworks/AVKit.framework"] load];
    kind = NSClassFromString(@"AVPictureInPictureController");
  }
  return kind;
}
// It takes the system a moment to see that it could. After two seconds it stays as it was.
static void start_floating(GTFilm *film, AVPictureInPictureController *own, int tries) {
  if (film->floating != own) return;
  if (own.pictureInPicturePossible) { [own startPictureInPicture]; return; }
  if (!tries) { [film land]; return; }
  dispatch_after(dispatch_time(DISPATCH_TIME_NOW, NSEC_PER_SEC / 20), dispatch_get_main_queue(), ^{
    start_floating(film, own, tries - 1);
  });
}
// The system can only take a film out of a layer. So there is one behind all that the window shows, where the video is.
void gt_videos_float(uint64_t number, double x, double y, double width, double height) {
  @autoreleasepool {
    GTFilm *film = films[@(number)];
    if (!film || film->floating) return;
    if (film->is_silent) { film->is_afloat = YES; return; }
    NSView *root = NSApp.keyWindow.contentView;
    if (!root || ![floating_kind() isPictureInPictureSupported]) return;
    AVPlayerLayer *layer = [AVPlayerLayer playerLayerWithPlayer:film->player];
    layer.frame = CGRectMake(x, root.bounds.size.height - y - height, width, height);
    film->behind = [[NSView alloc] initWithFrame:root.bounds];
    film->behind.wantsLayer = YES;
    [film->behind.layer addSublayer:layer];
    [root addSubview:film->behind positioned:NSWindowBelow relativeTo:nil];
    film->floating = [[floating_kind() alloc] initWithPlayerLayer:layer];
    film->floating.delegate = film;
    start_floating(film, film->floating, 40);
  }
}
enum { PLAY, PAUSE, SEEK, VOLUME, SPEED, LAND };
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
      case LAND:
        if (film->floating) [film->floating stopPictureInPicture];
        else film->is_afloat = NO;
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

enum { NOTHING, READY, AT, THERE, OVER, WAITING, FAILED, AFLOAT, RUNNING };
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
  if (film->is_afloat != film->is_told_afloat) { film->is_told_afloat = film->is_afloat; out[0] = film->is_afloat; return AFLOAT; }
  // The system's window has let it run or stop. At the end it stops by itself, which is told above.
  BOOL runs = film->player.rate != 0;
  if (film->floating && runs != film->runs && (runs || time < CMTimeGetSeconds(item.duration) - 0.1)) {
    film->runs = runs;
    film.is_over = NO;
    out[0] = runs;
    return RUNNING;
  }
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
