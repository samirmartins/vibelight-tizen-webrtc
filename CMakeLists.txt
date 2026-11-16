# Bootstrap adapted from the frozen prototype root (26fbbbe), GPL-3.0.
cmake_minimum_required(VERSION 3.25)
# vcpkg evaluates the manifest/toolchain during project(), before subdirectories.
set(VCPKG_MANIFEST_DIR "${CMAKE_CURRENT_SOURCE_DIR}/gateway" CACHE PATH "Gateway dependency manifest")
project(VibeLightWebRTC LANGUAGES C CXX)
include(CTest)
include(CheckCXXSourceCompiles)
include(CheckFunctionExists)
find_package(Python3 3.9 REQUIRED COMPONENTS Interpreter)
execute_process(COMMAND "${Python3_EXECUTABLE}" "${CMAKE_CURRENT_SOURCE_DIR}/tools/verify_gateway_import.py"
    RESULT_VARIABLE source_verification)
if(NOT source_verification EQUAL 0)
    message(FATAL_ERROR "Gateway source integrity verification failed")
endif()
find_package(Threads REQUIRED)
find_package(OpenSSL REQUIRED)
if(MINGW AND OPENSSL_USE_STATIC_LIBS)
    # Older FindOpenSSL modules omit system libraries for static Windows crypto.
    set_property(TARGET OpenSSL::Crypto APPEND PROPERTY INTERFACE_LINK_LIBRARIES
        ws2_32 crypt32 bcrypt advapi32)
endif()
set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)
set(CMAKE_CXX_EXTENSIONS OFF)
set(BUILD_SHARED_LIBS OFF)
set(CMAKE_RUNTIME_OUTPUT_DIRECTORY "${CMAKE_BINARY_DIR}/bin")
option(VIBELIGHT_BUILD_WINDOWS_HOST "Build the Windows host (not an installer)" OFF)
add_subdirectory(gateway)
