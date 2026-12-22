cmake_minimum_required(VERSION 3.22)
project(LuaTuning VERSION 1.1.2 LANGUAGES C CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

add_subdirectory(JUCE)

if(DEFINED ENV{ARA_SDK_PATH})
    juce_set_ara_sdk_path("$ENV{ARA_SDK_PATH}")
else()
    juce_set_ara_sdk_path("${CMAKE_CURRENT_SOURCE_DIR}/ARA_SDK")
endif()

juce_add_plugin(LuaTuning
    COMPANY_NAME "LuaTuning Audio"
    PLUGIN_MANUFACTURER_CODE LuaT
    PLUGIN_CODE LtA2
    BUNDLE_ID "com.luatuning.ara"
    FORMATS VST3 Standalone
    PRODUCT_NAME "LuaTuning"
    IS_SYNTH FALSE
    NEEDS_MIDI_INPUT FALSE
    NEEDS_MIDI_OUTPUT FALSE
    IS_MIDI_EFFECT FALSE
    IS_ARA_EFFECT TRUE
    EDITOR_WANTS_KEYBOARD_FOCUS TRUE
    COPY_PLUGIN_AFTER_BUILD FALSE
    VST3_CATEGORIES "Fx" "Pitch Shift" "Vocal"
    ARA_ANALYSIS_TYPES kARAContentTypeNotes
)

target_sources(LuaTuning PRIVATE
    Source/PluginProcessor.cpp
    Source/PluginEditor.cpp
    Source/ARADocumentController.cpp
    Source/AudioEngine/PitchDetector.cpp
    Source/AudioEngine/PSOLAShifter.cpp
)

target_compile_definitions(LuaTuning PUBLIC
    JUCE_WEB_BROWSER=0
    JUCE_USE_CURL=0
    JUCE_VST3_CAN_REPLACE_VST2=0
)

if(MSVC)
    target_compile_options(LuaTuning PRIVATE /utf-8)
endif()

target_link_libraries(LuaTuning PRIVATE
    juce::juce_audio_utils
    juce::juce_dsp
    juce::juce_recommended_config_flags
    juce::juce_recommended_lto_flags
    juce::juce_recommended_warning_flags
)
