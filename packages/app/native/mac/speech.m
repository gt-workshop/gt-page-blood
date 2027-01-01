// Reads aloud, as every app of a Mac can. Chromium does it in text_services_context_menu.mm, where the reasons are.
#import "app.h"

// No header says so.
@interface NSApplication (Speech)
- (void)speakString:(NSString *)text;
- (void)stopSpeaking:(id)sender;
@end

#pragma clang diagnostic push
#pragma clang diagnostic ignored "-Wdeprecated-declarations"
// The first versions of macOS 14 stammer with the voice that all apps share, so they have one of their own here.
static NSSpeechSynthesizer *own_voice(void) {
    static NSSpeechSynthesizer *voice;
    NSOperatingSystemVersion now = NSProcessInfo.processInfo.operatingSystemVersion;
    if (now.majorVersion != 14 || now.minorVersion >= 4) return nil;
    if (!voice) voice = [[NSSpeechSynthesizer alloc] initWithVoice:nil];
    return voice;
}
void gt_app_speak(const uint8_t *text, size_t size) {
    @autoreleasepool {
        NSString *words = gt_app_text(text, size);
        NSSpeechSynthesizer *voice = own_voice();
        if (!voice) return [NSApp speakString:words];
        if (voice.speaking) [voice stopSpeaking];
        [voice startSpeakingString:words];
    }
}
void gt_app_stop_speaking(id sender) {
    NSSpeechSynthesizer *voice = own_voice();
    if (voice) [voice stopSpeaking]; else [NSApp stopSpeaking:sender];
}
#pragma clang diagnostic pop
