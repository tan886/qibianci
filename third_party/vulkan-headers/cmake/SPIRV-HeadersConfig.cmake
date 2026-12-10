# 本地随源码分发的 SPIRV-Headers 版本文件。
# 目的：Android NDK 只提供 Vulkan C 头，不提供 SPIRV-Headers 的 CMake 包，
# 而 llama.cpp 的 ggml-vulkan 运行时代码需要 spirv/unified1/spirv.hpp。
get_filename_component(_qibianci_spirv_root "${CMAKE_CURRENT_LIST_DIR}/.." ABSOLUTE)

if(NOT TARGET SPIRV-Headers::SPIRV-Headers)
    add_library(SPIRV-Headers::SPIRV-Headers INTERFACE IMPORTED)
    set_target_properties(SPIRV-Headers::SPIRV-Headers PROPERTIES
        INTERFACE_INCLUDE_DIRECTORIES "${_qibianci_spirv_root}/include")
endif()

set(SPIRV-Headers_FOUND TRUE)
