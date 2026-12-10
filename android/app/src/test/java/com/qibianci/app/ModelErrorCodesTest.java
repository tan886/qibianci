package com.qibianci.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Test;

/** R11.2.2：错误码必须一一映射，禁止所有原生异常都退化成 INTERNAL。 */
public class ModelErrorCodesTest {

    @Test
    public void nativeCodesMapToSpecificCodes() {
        assertEquals(ModelErrorCodes.VULKAN_INIT_FAILED,
                ModelErrorCodes.fromNative(ModelErrorCodes.NATIVE_VULKAN_INIT_FAILED));
        assertEquals(ModelErrorCodes.GPU_OFFLOAD_FAILED,
                ModelErrorCodes.fromNative(ModelErrorCodes.NATIVE_GPU_OFFLOAD_FAILED));
        assertEquals(ModelErrorCodes.SAMPLER_INIT_FAILED,
                ModelErrorCodes.fromNative(ModelErrorCodes.NATIVE_SAMPLER_INIT_FAILED));
        assertEquals(ModelErrorCodes.JNI_EXCEPTION,
                ModelErrorCodes.fromNative(ModelErrorCodes.NATIVE_JNI_EXCEPTION));
        assertEquals(ModelErrorCodes.INVALID_ARGUMENT,
                ModelErrorCodes.fromNative(ModelErrorCodes.NATIVE_INVALID_ARGUMENT));
        assertEquals(ModelErrorCodes.INTERNAL_UNKNOWN,
                ModelErrorCodes.fromNative(ModelErrorCodes.NATIVE_INTERNAL_UNKNOWN));
        assertEquals(ModelErrorCodes.PREFILL_DECODE_FAILED,
                ModelErrorCodes.fromNative(ModelErrorCodes.NATIVE_PROMPT_DECODE_FAILED));
        assertEquals(ModelErrorCodes.GENERATION_DECODE_FAILED,
                ModelErrorCodes.fromNative(ModelErrorCodes.NATIVE_DECODE_FAILED));
        assertEquals(ModelErrorCodes.OUT_OF_MEMORY,
                ModelErrorCodes.fromNative(ModelErrorCodes.NATIVE_OUT_OF_MEMORY));
    }

    @Test
    public void unknownNativeCodeIsNotSilentlyOk() {
        String code = ModelErrorCodes.fromNative(-999);
        assertEquals(ModelErrorCodes.INTERNAL, code);
        assertFalse(ModelErrorCodes.isOk(-999));
        assertTrue(ModelErrorCodes.isOk(ModelErrorCodes.NATIVE_OK));
    }

    @Test
    public void messagesAreSpecific() {
        assertEquals("Vulkan 初始化失败", ModelErrorCodes.messageZh(ModelErrorCodes.VULKAN_INIT_FAILED));
        assertEquals("Prompt 预处理解码失败", ModelErrorCodes.messageZh(ModelErrorCodes.PREFILL_DECODE_FAILED));
        assertEquals("生成阶段解码失败", ModelErrorCodes.messageZh(ModelErrorCodes.GENERATION_DECODE_FAILED));
        assertEquals("采样器初始化失败", ModelErrorCodes.messageZh(ModelErrorCodes.SAMPLER_INIT_FAILED));
        assertEquals("原生层异常", ModelErrorCodes.messageZh(ModelErrorCodes.JNI_EXCEPTION));
        assertEquals("未知原生错误", ModelErrorCodes.messageZh(ModelErrorCodes.INTERNAL_UNKNOWN));
    }
}
