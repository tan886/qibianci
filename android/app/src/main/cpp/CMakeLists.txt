cmake_minimum_required(VERSION 3.22)
project(qibianci_llm C CXX)

set(CMAKE_C_STANDARD 11)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

set(LLAMA_SRC ${CMAKE_CURRENT_SOURCE_DIR}/../../../../../third_party/llama.cpp)
set(QIBIANCI_VULKAN_HEADERS ${CMAKE_CURRENT_SOURCE_DIR}/../../../../../third_party/vulkan-headers)

# R11 修复：Android Gradle 的 debug 变体会传入 CMAKE_BUILD_TYPE=Debug，
# CMake 默认 Debug 只有 -g、没有 -O，ggml/llama.cpp 会以 -O0 编译。
# 结果就是“模型能加载，但首 token 需要几分钟”，被前端判定为超时。
# 这里强制 Debug/RelWithDebInfo 也使用 -O3，避免用调试构建交付推理性能。
set(CMAKE_C_FLAGS_DEBUG "-O3 -g")
set(CMAKE_CXX_FLAGS_DEBUG "-O3 -g")
set(CMAKE_C_FLAGS_RELWITHDEBINFO "-O3 -g")
set(CMAKE_CXX_FLAGS_RELWITHDEBINFO "-O3 -g")

# R11.2：默认构建包含 Vulkan 后端（真机若 Vulkan 不可用会在运行时回退 CPU）。
# 需要纯 CPU 包时传 -DQIBIANCI_ENABLE_VULKAN=OFF 或 Gradle 参数 -PqibianciCpuOnly。
option(QIBIANCI_ENABLE_VULKAN "Build llama.cpp with Vulkan backend" ON)
option(QIBIANCI_ENABLE_FLASH_ATTN "Compile with flash-attention define (experimental)" OFF)

set(BUILD_SHARED_LIBS OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_TESTS OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_EXAMPLES OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_SERVER OFF CACHE BOOL "" FORCE)
set(LLAMA_BUILD_COMMON OFF CACHE BOOL "" FORCE)
set(LLAMA_CURL OFF CACHE BOOL "" FORCE)
set(LLAMA_OPENSSL OFF CACHE BOOL "" FORCE)
set(GGML_OPENMP OFF CACHE BOOL "" FORCE)
set(GGML_LLAMAFILE OFF CACHE BOOL "" FORCE)
set(GGML_NATIVE OFF CACHE BOOL "" FORCE)
set(GGML_BACKEND_DL OFF CACHE BOOL "" FORCE)

if(QIBIANCI_ENABLE_VULKAN)
    set(GGML_VULKAN ON CACHE BOOL "" FORCE)

    # NDK 自带 Vulkan C 头、glslc 与 libvulkan.so 存根；C++ 绑定和 SPIRV-Headers
    # 随源码放在 third_party/vulkan-headers，避免构建机额外安装 Vulkan SDK。
    if(NOT Vulkan_INCLUDE_DIR)
        set(Vulkan_INCLUDE_DIR "${QIBIANCI_VULKAN_HEADERS}/include" CACHE PATH "" FORCE)
    endif()
    if(NOT Vulkan_INCLUDE_DIRS)
        set(Vulkan_INCLUDE_DIRS "${QIBIANCI_VULKAN_HEADERS}/include" CACHE PATH "" FORCE)
    endif()
    if(NOT Vulkan_GLSLC_EXECUTABLE)
        if(CMAKE_HOST_SYSTEM_NAME STREQUAL "Windows")
            set(_qibianci_host_tag "windows-x86_64")
            set(_qibianci_host_exe_suffix ".exe")
        elseif(APPLE)
            set(_qibianci_host_tag "darwin-x86_64")
            set(_qibianci_host_exe_suffix "")
        else()
            set(_qibianci_host_tag "linux-x86_64")
            set(_qibianci_host_exe_suffix "")
        endif()
        set(Vulkan_GLSLC_EXECUTABLE
            "${ANDROID_NDK}/shader-tools/${_qibianci_host_tag}/glslc${_qibianci_host_exe_suffix}"
            CACHE FILEPATH "" FORCE)
    endif()
    if(NOT Vulkan_LIBRARY)
        # 选最高 API 级别的 libvulkan.so 存根，保证 Vulkan 1.1+ 符号（如
        # vkGetPhysicalDeviceFeatures2）在链接期可用。低版本设备运行时由 UI 回退 CPU。
        file(GLOB _qibianci_vulkan_api_dirs
            "${ANDROID_NDK}/toolchains/llvm/prebuilt/*/sysroot/usr/lib/aarch64-linux-android/[0-9]*")
        list(SORT _qibianci_vulkan_api_dirs COMPARE NATURAL ORDER DESCENDING)
        foreach(_qibianci_dir ${_qibianci_vulkan_api_dirs})
            if(EXISTS "${_qibianci_dir}/libvulkan.so")
                set(Vulkan_LIBRARY "${_qibianci_dir}/libvulkan.so" CACHE FILEPATH "" FORCE)
                break()
            endif()
        endforeach()
    endif()
    set(SPIRV-Headers_DIR "${QIBIANCI_VULKAN_HEADERS}/cmake" CACHE PATH "" FORCE)
    set(GGML_VULKAN_SPIRV_INCLUDE_DIR "${QIBIANCI_VULKAN_HEADERS}/include" CACHE PATH "" FORCE)

    # 交叉编译时 shader 生成器需要在主机上跑。构建机可能只有 NDK + Zig，
    # 没有 Visual Studio/MinGW，因此显式指定主机工具链。
    if(CMAKE_CROSSCOMPILING AND NOT GGML_VULKAN_SHADERS_GEN_TOOLCHAIN)
        find_program(QIBIANCI_PYTHON NAMES python3 python py)
        if(QIBIANCI_PYTHON)
            execute_process(
                COMMAND "${QIBIANCI_PYTHON}" -c
                    "import ziglang,os;print(os.path.join(os.path.dirname(ziglang.__file__),'zig.exe'))"
                OUTPUT_VARIABLE QIBIANCI_ZIG_EXECUTABLE
                OUTPUT_STRIP_TRAILING_WHITESPACE
                ERROR_QUIET)
        endif()
        if(QIBIANCI_ZIG_EXECUTABLE AND EXISTS "${QIBIANCI_ZIG_EXECUTABLE}")
            file(TO_CMAKE_PATH "${QIBIANCI_ZIG_EXECUTABLE}" QIBIANCI_ZIG_EXECUTABLE)
            find_program(QIBIANCI_NINJA_EXECUTABLE NAMES ninja)
            if(NOT QIBIANCI_NINJA_EXECUTABLE)
                set(QIBIANCI_NINJA_EXECUTABLE "${CMAKE_MAKE_PROGRAM}")
            endif()
            file(TO_CMAKE_PATH "${QIBIANCI_NINJA_EXECUTABLE}" QIBIANCI_NINJA_EXECUTABLE)
            configure_file(
                "${CMAKE_CURRENT_SOURCE_DIR}/host-toolchain-zig.cmake.in"
                "${CMAKE_BINARY_DIR}/host-toolchain-zig.cmake" @ONLY)
            set(GGML_VULKAN_SHADERS_GEN_TOOLCHAIN
                "${CMAKE_BINARY_DIR}/host-toolchain-zig.cmake" CACHE FILEPATH "" FORCE)
            message(STATUS "Qibianci: Vulkan shader host toolchain via ${QIBIANCI_ZIG_EXECUTABLE}")
        else()
            message(WARNING
                "Qibianci: 未找到 Zig 主机编译器，vulkan-shaders-gen 可能无法构建。"
                "请安装 ziglang（pip install ziglang）或传 -DGGML_VULKAN_SHADERS_GEN_TOOLCHAIN=...")
        endif()
    endif()

    message(STATUS "Qibianci: Vulkan backend enabled (glslc=${Vulkan_GLSLC_EXECUTABLE})")
else()
    set(GGML_VULKAN OFF CACHE BOOL "" FORCE)
    message(STATUS "Qibianci: CPU backend only (Vulkan not requested)")
endif()

add_subdirectory(${LLAMA_SRC} llama-build)

# ggml 的 Vulkan 后端以 OBJECT 库形式编入静态 llama/ggml。
# 必须把 libvulkan.so 作为系统库链接进最终 JNI 库，运行时由 Android 系统提供。
set(QIBIANCI_EXTRA_LIBS "")
if(QIBIANCI_ENABLE_VULKAN AND Vulkan_LIBRARY)
    list(APPEND QIBIANCI_EXTRA_LIBS "${Vulkan_LIBRARY}")
endif()

add_library(qibianci_llm SHARED qibianci_llm.cpp)
target_include_directories(qibianci_llm PRIVATE
        ${LLAMA_SRC}/include
        ${LLAMA_SRC}/ggml/include)
target_link_libraries(qibianci_llm
        llama
        android
        log
        ${QIBIANCI_EXTRA_LIBS})
target_compile_options(qibianci_llm PRIVATE -O3 -fexceptions -frtti)

if(QIBIANCI_ENABLE_VULKAN)
    target_compile_definitions(qibianci_llm PRIVATE QIBIANCI_VULKAN_ENABLED=1)
endif()
if(QIBIANCI_ENABLE_FLASH_ATTN)
    target_compile_definitions(qibianci_llm PRIVATE QIBIANCI_FLASH_ATTN_ENABLED=1)
endif()
