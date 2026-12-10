package com.qibianci.app;

/**
 * 模型运行时唯一状态。所有插件共享同一个状态机，禁止再用多个布尔值拼状态。
 */
public enum ModelOperationState {
    IDLE("空闲"),
    VERIFYING("校验中"),
    UNLOADING("卸载中"),
    LOADING("加载中"),
    INITIALIZING_BACKEND("初始化推理后端"),
    CREATING_CONTEXT("创建推理上下文"),
    CANCELLING_LOAD("取消加载中"),
    READY("已加载"),
    GENERATING("生成中"),
    STOPPING("停止中"),
    DOWNLOADING("下载中"),
    PAUSED("已暂停"),
    VERIFYING_DOWNLOAD("下载校验中"),
    IMPORTING("导入中"),
    DELETING("删除中"),
    FAILED("异常");

    private final String labelZh;

    ModelOperationState(String labelZh) {
        this.labelZh = labelZh;
    }

    public String labelZh() {
        return labelZh;
    }

    /** native 模型资源是否已占用（此时禁止删除/覆盖文件）。 */
    public boolean holdsNativeModel() {
        return this == READY || this == GENERATING || this == STOPPING || this == UNLOADING
                || this == LOADING || this == INITIALIZING_BACKEND || this == CREATING_CONTEXT;
    }

    /** 已加载模型在当前状态下是否仍驻留有效（未被卸载或热切换替换）。 */
    public boolean keepsLoadedModel() {
        return this == READY || this == GENERATING || this == STOPPING
                || this == DOWNLOADING || this == PAUSED || this == VERIFYING_DOWNLOAD
                || this == IMPORTING || this == DELETING;
    }

    public boolean isTransitional() {
        return this == VERIFYING || this == LOADING || this == INITIALIZING_BACKEND
                || this == CREATING_CONTEXT || this == CANCELLING_LOAD
                || this == STOPPING || this == UNLOADING || this == VERIFYING_DOWNLOAD
                || this == IMPORTING || this == DELETING;
    }
}
