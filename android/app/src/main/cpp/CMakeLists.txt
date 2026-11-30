cmake_minimum_required(VERSION 3.22)
project(qibianci_llm C CXX)

set(CMAKE_C_STANDARD 11)
set(CMAKE_CXX_STANDARD 17)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

set(LLAMA_SRC ${CMAKE_CURRENT_SOURCE_DIR}/../../../../../third_party/llama.cpp)

# R11 修复：Android Gradle 的 debug 变体会传入 CMAKE_BUILD_TYPE=Debug，
# CMake 默认 Debug 只有 -g、没有 -O，ggml/llama.cpp 会以 -O0 编译。
# 结果就是“模型能加载，但首 token 需要几分钟”，被前端判定为超时。
# 这里强制 Debug/RelWithDebInfo 也使用 -O3，避免用调试构建交付推理性能。
set(CMAKE_C_FLAGS_DEBUG "-O3 -g")
set(CMAKE_CXX_FLAGS_DEBUG "-O3 -g")
set(CMAKE_C_FLAGS_RELWITHDEBINFO "-O3 -g")
set(CMAKE_CXX_FLAGS_RELWITHDEBINFO "-O3 -g")

# R11：Vulkan 是“可选实验构建”，默认关闭，绝不影响 CPU 模式的稳定性。
option(QIBIANCI_ENABLE_VULKAN "Build llama.cpp with Vulkan backend (experimental)" OFF)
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
set(GGML_VULKAN OFF CACHE BOOL "" FORCE)

if(QIBIANCI_ENABLE_VULKAN)
    set(GGML_VULKAN ON CACHE BOOL "" FORCE)
    message(STATUS "Qibianci: Vulkan backend requested (experimental)")
else()
    message(STATUS "Qibianci: CPU backend only (Vulkan not requested)")
endif()

add_subdirectory(${LLAMA_SRC} llama-build)

add_library(qibianci_llm SHARED qibianci_llm.cpp)
target_include_directories(qibianci_llm PRIVATE
        ${LLAMA_SRC}/include
        ${LLAMA_SRC}/ggml/include)
target_link_libraries(qibianci_llm
        llama
        android
        log)
target_compile_options(qibianci_llm PRIVATE -O3 -fexceptions -frtti)

if(QIBIANCI_ENABLE_VULKAN)
    target_compile_definitions(qibianci_llm PRIVATE QIBIANCI_VULKAN_ENABLED=1)
endif()
if(QIBIANCI_ENABLE_FLASH_ATTN)
    target_compile_definitions(qibianci_llm PRIVATE QIBIANCI_FLASH_ATTN_ENABLED=1)
endif()
