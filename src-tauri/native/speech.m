#import <AVFoundation/AVFoundation.h>
#import <Speech/Speech.h>

// Live dictation: Apple's on-device speech recognizer, fed straight from the
// microphone, reports words while you speak. Rust serializes start and stop.

typedef void (*ditto_partial_cb)(const char *text);

static AVAudioEngine *engine;
static SFSpeechRecognizer *recognizer;
static SFSpeechAudioBufferRecognitionRequest *request;
static SFSpeechRecognitionTask *task;
static NSString *latest;
static BOOL finished;
static NSCondition *done;

/// 1 when on-device recognition is available and allowed, 0 when it isn't
/// (Ditto then uses Whisper), -1 when the user turned speech recognition off.
int ditto_live_available(void) {
    @autoreleasepool {
        SFSpeechRecognizer *r = [[SFSpeechRecognizer alloc] initWithLocale:[NSLocale currentLocale]];
        if (!r) r = [[SFSpeechRecognizer alloc] initWithLocale:[NSLocale localeWithLocaleIdentifier:@"en-US"]];
        if (!r || !r.supportsOnDeviceRecognition) return 0;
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

char *ditto_live_start(ditto_partial_cb on_partial) {
    @autoreleasepool {
        recognizer = [[SFSpeechRecognizer alloc] initWithLocale:[NSLocale currentLocale]];
        if (!recognizer || !recognizer.supportsOnDeviceRecognition)
            recognizer = [[SFSpeechRecognizer alloc] initWithLocale:[NSLocale localeWithLocaleIdentifier:@"en-US"]];
        request = [[SFSpeechAudioBufferRecognitionRequest alloc] init];
        request.shouldReportPartialResults = YES;
        request.requiresOnDeviceRecognition = YES;  // Audio never leaves the Mac.
        request.addsPunctuation = YES;
        request.taskHint = SFSpeechRecognitionTaskHintDictation;
        latest = @"";
        finished = NO;
        done = [[NSCondition alloc] init];

        engine = [[AVAudioEngine alloc] init];
        AVAudioInputNode *input = engine.inputNode;
        AVAudioFormat *format = [input outputFormatForBus:0];
        if (format.sampleRate == 0) {
            engine = nil;
            return strdup("No microphone is available. Check your input device.");
        }
        SFSpeechAudioBufferRecognitionRequest *feed = request;
        [input installTapOnBus:0 bufferSize:1024 format:format block:^(AVAudioPCMBuffer *buffer, AVAudioTime *when) {
            [feed appendAudioPCMBuffer:buffer];
        }];
        task = [recognizer recognitionTaskWithRequest:request resultHandler:^(SFSpeechRecognitionResult *result, NSError *error) {
            [done lock];
            if (result) {
                latest = result.bestTranscription.formattedString ?: @"";
                if (on_partial) on_partial(latest.UTF8String);
            }
            if (error || result.isFinal) {
                finished = YES;
                [done broadcast];
            }
            [done unlock];
        }];
        [engine prepare];
        NSError *error = nil;
        if (![engine startAndReturnError:&error]) {
            [input removeTapOnBus:0];
            [task cancel];
            engine = nil; task = nil; request = nil;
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
char *ditto_live_stop(void) {
    @autoreleasepool {
        if (!request) return strdup("");
        stop_audio();
        [request endAudio];
        [done lock];
        NSDate *deadline = [NSDate dateWithTimeIntervalSinceNow:2.0];
        while (!finished && [done waitUntilDate:deadline]) {}
        NSString *text = latest ?: @"";
        [done unlock];
        [task cancel];
        task = nil; request = nil; recognizer = nil;
        return strdup(text.UTF8String);
    }
}

void ditto_live_cancel(void) {
    @autoreleasepool {
        if (!request) return;
        stop_audio();
        [task cancel];
        task = nil; request = nil; recognizer = nil;
    }
}
