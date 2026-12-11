#import <Foundation/Foundation.h>

// TCC terminates the process if a permission is requested without a usage description.
static inline BOOL ditto_has_usage_description(NSString *key) {
    id value = [[NSBundle mainBundle] objectForInfoDictionaryKey:key];
    return [value isKindOfClass:[NSString class]] &&
        [value stringByTrimmingCharactersInSet:[NSCharacterSet whitespaceAndNewlineCharacterSet]].length > 0;
}
