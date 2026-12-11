#import <AVFoundation/AVFoundation.h>
#import <Speech/Speech.h>
#import "privacy.h"

// Live dictation: Apple's on-device speech recognizer, fed straight from the
// microphone, reports words while you speak. Rust serializes start and stop.

typedef void (*ditto_partial_cb)(const char *owner, const char *text);

static AVAudioEngine *engine;
static SFSpeechRecognizer *recognizer;
static SFSpeechAudioBufferRecognitionRequest *request;
static SFSpeechRecognitionTask *task;

@interface DittoSpeechTurn : NSObject
@property (strong) NSCondition *condition;
@property (copy) NSString *latest;
@property (copy) NSString *failure;
@property BOOL finished;
@property BOOL closed;
@end
@implementation DittoSpeechTurn
@end
static DittoSpeechTurn *turn;

static SFSpeechRecognizer *on_device_recognizer(void) {
    SFSpeechRecognizer *r = [[SFSpeechRecognizer alloc] initWithLocale:[NSLocale currentLocale]];
    if (!r.supportsOnDeviceRecognition)
        r = [[SFSpeechRecognizer alloc] initWithLocale:[NSLocale localeWithLocaleIdentifier:@"en-US"]];
    return r.supportsOnDeviceRecognition ? r : nil;
}

/// 1 when on-device recognition is available and allowed, 0 when it isn't
/// (Ditto then uses Whisper), -1 when the user turned speech recognition off.
int ditto_live_available(void) {
    @autoreleasepool {
        // TCC may attribute an unbundled dev process to its launcher instead of its embedded plist.
        if (![[NSBundle mainBundle].bundleURL.pathExtension isEqualToString:@"app"] ||
            !ditto_has_usage_description(@"NSSpeechRecognitionUsageDescription") || !on_device_recognizer()) return 0;
        SFSpeechRecognizerAuthorizationStatus status = [SFSpeechRecognizer authorizationStatus];
        if (status == SFSpeechRecognizerAuthorizationStatusNotDetermined) {
            dispatch_semaphore_t asked = dispatch_semaphore_create(0);
            [SFSpeechRecognizer requestAuthorization:^(SFSpeechRecognizerAuthorizationStatus s) {
                dispatch_semaphore_signal(asked);
            }];
            dispatch_semaphore_wait(asked, dispatch_time(DISPATCH_TIME_NOW, 60 * NSEC_PER_SEC));
            status = [SFSpeechRecognizer authorizationStatus];
        }
        if (status == SFSpeechRecognizerAuthorizationStatusAuthorized) return 1;
        return status == SFSpeechRecognizerAuthorizationStatusDenied ? -1 : 0;
    }
}

static void close_turn(void) {
    [turn.condition lock];
    turn.closed = YES;
    [turn.condition unlock];
    [task cancel];
    task = nil; request = nil; recognizer = nil; turn = nil;
}

char *ditto_live_start(const char *owner, ditto_partial_cb on_partial) {
    @autoreleasepool {
        recognizer = on_device_recognizer();
        if (!recognizer || !recognizer.available) {
            recognizer = nil;
            return strdup("On-device speech recognition is unavailable.");
        }

        engine = [[AVAudioEngine alloc] init];
        AVAudioInputNode *input = engine.inputNode;
        AVAudioFormat *format = [input outputFormatForBus:0];
        if (format.sampleRate == 0 || format.channelCount == 0) {
            engine = nil;
            recognizer = nil;
            return strdup("No microphone is available. Check your input device.");
        }
        request = [[SFSpeechAudioBufferRecognitionRequest alloc] init];
        request.shouldReportPartialResults = YES;
        request.requiresOnDeviceRecognition = YES;  // Audio never leaves the Mac.
        if (@available(macOS 13.0, *)) request.addsPunctuation = YES;
        request.taskHint = SFSpeechRecognitionTaskHintDictation;
        DittoSpeechTurn *current = [[DittoSpeechTurn alloc] init];
        current.condition = [[NSCondition alloc] init];
        NSString *captureOwner = owner ? [NSString stringWithUTF8String:owner] : nil;
        turn = current;
        SFSpeechAudioBufferRecognitionRequest *feed = request;
        [input installTapOnBus:0 bufferSize:1024 format:format block:^(AVAudioPCMBuffer *buffer, AVAudioTime *when) {
            [feed appendAudioPCMBuffer:buffer];
        }];
        task = [recognizer recognitionTaskWithRequest:request resultHandler:^(SFSpeechRecognitionResult *result, NSError *error) {
            [current.condition lock];
            if (!current.closed && result) {
                current.latest = result.bestTranscription.formattedString ?: @"";
                if (on_partial) on_partial(captureOwner.UTF8String, current.latest.UTF8String);
            }
            if (error || result.isFinal) {
                if (error && !current.closed) current.failure = error.localizedDescription;
                current.finished = YES;
                [current.condition broadcast];
            }
            [current.condition unlock];
        }];
        [engine prepare];
        NSError *error = nil;
        if (![engine startAndReturnError:&error]) {
            [input removeTapOnBus:0];
            engine = nil;
            close_turn();
            return strdup((error.localizedDescription ?: @"Could not start the microphone.").UTF8String);
        }
        return NULL;
    }
}

static void stop_audio(void) {
    [engine.inputNode removeTapOnBus:0];
    [engine stop];
    engine = nil;
}

/// Stops listening and returns the final transcript (waits briefly for the last words).
char *ditto_live_stop(char **failure) {
    @autoreleasepool {
        if (!request) return strdup("");
        stop_audio();
        [request endAudio];
        [turn.condition lock];
        NSDate *deadline = [NSDate dateWithTimeIntervalSinceNow:2.0];
        while (!turn.finished && [turn.condition waitUntilDate:deadline]) {}
        NSString *text = turn.latest ?: @"";
        if (turn.failure && ![text stringByTrimmingCharactersInSet:NSCharacterSet.whitespaceAndNewlineCharacterSet].length)
            *failure = strdup(turn.failure.UTF8String);
        turn.closed = YES;
        [turn.condition unlock];
        close_turn();
        return strdup(text.UTF8String);
    }
}

void ditto_live_cancel(void) {
    @autoreleasepool {
        if (!request) return;
        stop_audio();
        close_turn();
    }
}
