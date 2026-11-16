# All dependencies must already exist locally. No implicit fetch or script bootstrap.
if(NOT EXISTS "${CMAKE_CURRENT_SOURCE_DIR}/third_party/json/single_include/nlohmann/json.hpp")
    message(FATAL_ERROR "Verified JSON source is missing")
endif()
add_library(vg_json INTERFACE)
target_include_directories(vg_json SYSTEM INTERFACE third_party/json/single_include)
set(ENET_NO_INSTALL ON CACHE BOOL "" FORCE)
add_subdirectory(third_party/moonlight-common-c EXCLUDE_FROM_ALL)
target_link_libraries(moonlight-common-c PRIVATE OpenSSL::Crypto)

add_library(vg_core src/gateway/ClientAuthorization.cpp
    src/gateway/HostIdentity.cpp
    src/gateway/ArtworkTransfer.cpp
    src/gateway/PrivateRuntimeFile.cpp src/gateway/TvPairing.cpp
    src/gateway/ApplicationArtworkCache.cpp src/gateway/GatewayLifecycle.cpp
    src/gateway/GatewayProtocol.cpp src/gateway/ServiceIpcProtocol.cpp
    src/gateway/ManagementIpcProtocol.cpp src/session/StreamSettings.cpp
    src/webrtc/SamsungSdp.cpp src/media/Av1Payload.cpp)
target_include_directories(vg_core PUBLIC src)
target_link_libraries(vg_core PUBLIC vg_json OpenSSL::Crypto Threads::Threads)
if(WIN32)
    target_link_libraries(vg_core PRIVATE crypt32 advapi32 ws2_32)
endif()

add_library(vg_media src/media/HevcSpsParser.cpp src/media/Av1SequenceHeader.cpp src/moonlight/MoonlightVideoProfile.cpp
    src/moonlight/MoonlightMediaBridge.cpp)
find_path(DAV1D_INCLUDE_DIR dav1d/dav1d.h REQUIRED)
find_library(DAV1D_LIBRARY NAMES dav1d REQUIRED)
target_include_directories(vg_media PRIVATE ${DAV1D_INCLUDE_DIR})
target_link_libraries(vg_media PRIVATE ${DAV1D_LIBRARY})
target_include_directories(vg_media PUBLIC src)
target_link_libraries(vg_media PUBLIC vg_core moonlight-common-c)

add_library(vg_input src/moonlight/input/MoonlightInputBridgeV2.cpp)
target_include_directories(vg_input PUBLIC src)
target_link_libraries(vg_input PUBLIC vg_core moonlight-common-c)

if(BUILD_TESTING)
    foreach(name IN ITEMS MediaFormats CorePolicies SessionRecovery HostIdentity TvPairing ArtworkTransfer DiagnosticsOff ApplicationArtworkCache GatewayLifecycle GatewayProtocol
            ServiceIpcProtocol ManagementIpcProtocol MoonlightMediaBridge MoonlightInputBridgeV2)
        add_executable(${name}Test tests/${name}Test.cpp)
        target_link_libraries(${name}Test PRIVATE vg_core vg_media vg_input)
        add_test(NAME ${name} COMMAND ${name}Test)
        set_tests_properties(${name} PROPERTIES TIMEOUT 30)
    endforeach()
endif()

if(BUILD_TESTING)
    target_include_directories(CorePoliciesTest PRIVATE third_party/libdatachannel/include)
endif()

if(VIBELIGHT_BUILD_WINDOWS_HOST)
    if(NOT WIN32)
        message(FATAL_ERROR "The Linux host port is deferred; select a Windows toolchain")
    endif()
    enable_language(RC)
    if(VIBELIGHT_WINDOWS_SOURCES)
        execute_process(COMMAND "${Python3_EXECUTABLE}" "${CMAKE_SOURCE_DIR}/tools/windows/verify_sources.py" --sources "${VIBELIGHT_WINDOWS_SOURCES}"
            RESULT_VARIABLE windows_source_verification)
        if(NOT windows_source_verification EQUAL 0)
            message(FATAL_ERROR "Windows source integrity verification failed")
        endif()
        include("${CMAKE_SOURCE_DIR}/tools/windows/Dependencies.cmake")
        vibelight_add_windows_dependencies()
    else()
        find_package(CURL CONFIG REQUIRED)
        find_package(LibDataChannel CONFIG REQUIRED)
        find_package(pugixml CONFIG REQUIRED)
    endif()
    add_library(vg_webrtc src/webrtc/WebRtcMediaSender.cpp)
    target_link_libraries(vg_webrtc PUBLIC vg_core LibDataChannel::LibDataChannel)
    add_library(vg_host_control src/moonlight/HdrMetadata.cpp src/moonlight/control/SunshineLaunchQuery.cpp src/moonlight/control/MoonlightStreamConfiguration.cpp
        src/moonlight/control/MoonlightIdentity.cpp src/moonlight/control/MoonlightPairing.cpp
        src/moonlight/control/MoonlightSession.cpp src/moonlight/control/SunshineHttpClient.cpp
        src/platform/WindowsDisplayState.cpp)
    target_link_libraries(vg_host_control PUBLIC vg_media vg_input CURL::libcurl
        pugixml::pugixml OpenSSL::SSL advapi32 shell32 ole32 user32 ws2_32)
    add_library(vg_windows_startup src/gateway/WindowsStartupSettings.cpp)
    target_link_libraries(vg_windows_startup PUBLIC vg_core advapi32 user32)
    add_library(vg_windows_discovery src/gateway/WindowsGatewayDiscovery.cpp)
    target_include_directories(vg_windows_discovery PUBLIC src)
    target_link_libraries(vg_windows_discovery PUBLIC ws2_32 Threads::Threads)
    add_executable(vibelight_gateway WIN32 src/main.cpp src/H264AnnexBReader.cpp src/OpusFileReader.cpp
        src/gateway/WindowsEntry.cpp src/gateway/WindowsTray.cpp resources/WindowsResources.rc
        src/gateway/WindowsUiStyle.cpp
        src/gateway/WindowsTvApproval.cpp
        src/gateway/WindowsGatewayUi.cpp
        src/gateway/WindowsServiceHost.cpp src/gateway/ServiceIpcServer.cpp src/gateway/ManagementIpcClient.cpp)
    target_include_directories(vibelight_gateway PRIVATE resources)
    target_link_libraries(vibelight_gateway PRIVATE vg_host_control vg_webrtc vg_windows_startup vg_windows_discovery wtsapi32 gdi32 iphlpapi)
    if(MINGW)
        target_link_options(vibelight_gateway PRIVATE -municode)
    endif()
    if(BUILD_TESTING)
        # Test-only GUI driver, never linked into the gateway or distributed as a helper.
        add_executable(WindowsDiscoveryTest tests/WindowsDiscoveryTest.cpp)
        target_link_libraries(WindowsDiscoveryTest PRIVATE vg_windows_discovery)
        add_test(NAME WindowsDiscovery COMMAND WindowsDiscoveryTest)
        add_executable(WindowsStartupSettingsTest tests/WindowsStartupSettingsTest.cpp)
        target_link_libraries(WindowsStartupSettingsTest PRIVATE vg_windows_startup shell32)
        add_test(NAME WindowsStartupSettings COMMAND WindowsStartupSettingsTest)
        add_executable(TvApprovalDriver tests/TvApprovalDriver.cpp)
        target_link_libraries(TvApprovalDriver PRIVATE user32 gdi32)
        add_executable(GatewayUiDriver tests/GatewayUiDriver.cpp)
        target_include_directories(GatewayUiDriver PRIVATE src)
        target_link_libraries(GatewayUiDriver PRIVATE user32 gdi32 vg_json vg_windows_startup)
        add_executable(WindowsCryptoTest tests/WindowsCryptoTest.cpp)
        target_link_libraries(WindowsCryptoTest PRIVATE OpenSSL::Crypto bcrypt)
        add_test(NAME WindowsCrypto COMMAND WindowsCryptoTest)
        add_executable(WebRtcMediaSenderTest tests/WebRtcMediaSenderTest.cpp)
        add_executable(BrowserMediaProbe tests/BrowserMediaProbe.cpp)
        target_link_libraries(BrowserMediaProbe PRIVATE vg_webrtc)
        target_link_libraries(WebRtcMediaSenderTest PRIVATE vg_webrtc)
        add_test(NAME WebRtcMediaSender COMMAND WebRtcMediaSenderTest)
        add_executable(MoonlightControlTest tests/MoonlightControlTest.cpp)
        target_link_libraries(MoonlightControlTest PRIVATE vg_host_control)
        add_test(NAME MoonlightControl COMMAND MoonlightControlTest)
        add_executable(SunshineCancellationTest tests/SunshineCancellationTest.cpp)
        target_link_libraries(SunshineCancellationTest PRIVATE vg_host_control ws2_32)
        add_test(NAME SunshineCancellation COMMAND SunshineCancellationTest)
        set_tests_properties(SunshineCancellation PROPERTIES TIMEOUT 15)
        set_tests_properties(WebRtcMediaSender MoonlightControl PROPERTIES TIMEOUT 60)
    endif()
endif()
