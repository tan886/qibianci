package com.qibianci.app;

import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;

/** 模型文件 I/O 单线程池：SHA-256、导入复制等重 I/O 统一在这里串行执行。 */
public final class ModelTaskExecutors {
    private ModelTaskExecutors() {}

    private static final ExecutorService IO = Executors.newSingleThreadExecutor(r -> {
        Thread t = new Thread(r, "qibianci-model-io");
        t.setDaemon(true);
        return t;
    });

    public static ExecutorService io() {
        return IO;
    }
}
