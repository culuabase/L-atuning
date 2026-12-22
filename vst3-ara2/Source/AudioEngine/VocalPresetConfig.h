#pragma once

namespace voxera::config {
    inline constexpr const char* kPluginVersion        = "1.1.0";
    inline constexpr int         kDefaultKeyRoot       = 0;       // C
    inline constexpr const char* kDefaultScaleName     = "major";
    inline constexpr float       kSessionBpm           = 108.0f;
    inline constexpr float       kDefaultCorrectionAmt = 0.72f;
    inline constexpr float       kDefaultDriftSmooth   = 0.38f;
    inline constexpr float       kDefaultTransitionMs  = 65.0f;
    inline constexpr float       kDefaultVibratoKeep   = 0.88f;
    inline constexpr float       kDefaultHumanize      = 0.28f;
    inline constexpr bool        kDefaultFormantLock   = true;
}
