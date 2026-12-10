package com.qibianci.app;

import static org.junit.Assert.assertEquals;
import static org.junit.Assert.assertFalse;
import static org.junit.Assert.assertTrue;

import org.junit.Before;
import org.junit.Test;

/**
 * R11.2 状态机回归：
 * - 热切换必须能从 READY / GENERATING / FAILED 进入，不需要退出 APP；
 * - 旧 operationId 的完成事件不能覆盖新状态；
 * - 加载/生成/卸载的非法并发必须被拒绝。
 */
public class ModelOperationCoordinatorTest {
    private ModelOperationCoordinator coordinator;

    @Before
    public void setUp() {
        coordinator = ModelOperationCoordinator.get();
        coordinator.forceIdle();
    }

    private void loadReady(String modelId) {
        ModelOperationCoordinator.Grant grant = coordinator.beginLoadOrSwitch(modelId);
        assertTrue(grant.ok);
        assertTrue(coordinator.completeLoad(grant.operationId, modelId));
        assertEquals(ModelOperationState.READY, coordinator.state());
    }

    @Test
    public void freshLoadEntersVerifyingThenReady() {
        ModelOperationCoordinator.Grant grant = coordinator.beginLoadOrSwitch("m0");
        assertTrue(grant.ok);
        assertFalse(grant.needsUnload);
        assertEquals(ModelOperationState.VERIFYING, coordinator.state());
        assertTrue(coordinator.advance(grant.operationId,
                ModelOperationState.VERIFYING, ModelOperationState.LOADING));
        assertTrue(coordinator.completeLoad(grant.operationId, "m0"));
        assertEquals(ModelOperationState.READY, coordinator.state());
        assertEquals("m0", coordinator.loadedModelId());
    }

    @Test
    public void switchFromReadyIsAllowedWithoutManualUnload() {
        loadReady("m0");
        ModelOperationCoordinator.Grant grant = coordinator.beginLoadOrSwitch("m1");
        assertTrue(grant.ok);
        assertTrue(grant.needsUnload);
        assertEquals(ModelOperationState.UNLOADING, coordinator.state());
        assertTrue(coordinator.advance(grant.operationId,
                ModelOperationState.UNLOADING, ModelOperationState.VERIFYING));
        assertTrue(coordinator.completeLoad(grant.operationId, "m1"));
        assertEquals("m1", coordinator.loadedModelId());
    }

    @Test
    public void switchFromGeneratingIsAllowed() {
        loadReady("m0");
        ModelOperationCoordinator.Grant gen = coordinator.beginGenerate("m0");
        assertTrue(gen.ok);
        assertEquals(ModelOperationState.GENERATING, coordinator.state());
        ModelOperationCoordinator.Grant sw = coordinator.beginLoadOrSwitch("m1");
        assertTrue(sw.ok);
        assertTrue(sw.needsUnload);
        assertEquals(ModelOperationState.UNLOADING, coordinator.state());
    }

    @Test
    public void oldGenerationCompletionCannotOverrideSwitch() {
        loadReady("m0");
        ModelOperationCoordinator.Grant gen = coordinator.beginGenerate("m0");
        ModelOperationCoordinator.Grant sw = coordinator.beginLoadOrSwitch("m1");
        assertFalse(coordinator.completeGenerate(gen.operationId, "done"));
        assertEquals(ModelOperationState.UNLOADING, coordinator.state());
        assertTrue(coordinator.isCurrent(sw.operationId));
    }

    @Test
    public void switchFromFailedIsAllowed() {
        ModelOperationCoordinator.Grant grant = coordinator.beginUnload();
        assertFalse(grant.ok);
        loadReady("m0");
        ModelOperationCoordinator.Grant unload = coordinator.beginUnload();
        assertTrue(unload.ok);
        assertTrue(coordinator.failUnload(unload.operationId, "X", "fail"));
        assertEquals(ModelOperationState.FAILED, coordinator.state());
        ModelOperationCoordinator.Grant sw = coordinator.beginLoadOrSwitch("m1");
        assertTrue(sw.ok);
        assertTrue(sw.needsUnload);
    }

    @Test
    public void unloadFromGeneratingIsAcceptedForHotSwitch() {
        loadReady("m0");
        assertTrue(coordinator.beginGenerate("m0").ok);
        ModelOperationCoordinator.Grant unload = coordinator.beginUnload();
        assertTrue(unload.ok);
        assertEquals(ModelOperationState.UNLOADING, coordinator.state());
    }

    @Test
    public void secondLoadWhileLoadingIsRejected() {
        ModelOperationCoordinator.Grant first = coordinator.beginLoadOrSwitch("m0");
        assertTrue(first.ok);
        ModelOperationCoordinator.Grant second = coordinator.beginLoadOrSwitch("m1");
        assertFalse(second.ok);
        assertEquals(ModelErrorCodes.BUSY, second.code);
    }

    @Test
    public void generateRequiresReadyAndMatchingModel() {
        loadReady("m0");
        ModelOperationCoordinator.Grant gen = coordinator.beginGenerate("m0");
        assertTrue(gen.ok);
        assertFalse(coordinator.beginGenerate("m0").ok);
        assertTrue(coordinator.completeGenerate(gen.operationId, "done"));
        assertFalse(coordinator.beginGenerate("m9").ok);
    }

    @Test
    public void stopTransitionsToStoppingAndBackToReady() {
        loadReady("m0");
        ModelOperationCoordinator.Grant gen = coordinator.beginGenerate("m0");
        assertTrue(coordinator.beginStop().ok);
        assertEquals(ModelOperationState.STOPPING, coordinator.state());
        assertTrue(coordinator.completeGenerate(gen.operationId, "cancelled"));
        assertEquals(ModelOperationState.READY, coordinator.state());
    }

    @Test
    public void cancelLoadRecoversToIdle() {
        ModelOperationCoordinator.Grant grant = coordinator.beginLoadOrSwitch("m0");
        assertTrue(coordinator.beginCancelLoad(grant.operationId));
        assertEquals(ModelOperationState.CANCELLING_LOAD, coordinator.state());
        assertTrue(coordinator.abortLoad(grant.operationId, ModelErrorCodes.CANCELLED, "cancelled"));
        assertEquals(ModelOperationState.IDLE, coordinator.state());
        assertEquals("", coordinator.loadedModelId());
    }

    @Test
    public void downloadOtherModelWhileReadyRestoresReadyOnComplete() {
        loadReady("m0");
        ModelOperationCoordinator.Grant selfDl = coordinator.beginDownload("m0");
        assertFalse(selfDl.ok);
        assertEquals(ModelErrorCodes.MODEL_IN_USE, selfDl.code);

        ModelOperationCoordinator.Grant otherDl = coordinator.beginDownload("m1");
        assertTrue(otherDl.ok);
        assertEquals(ModelOperationState.DOWNLOADING, coordinator.state());
        assertTrue(coordinator.state().keepsLoadedModel());
        assertTrue(coordinator.completeSimple(otherDl.operationId, "download-completed"));
        assertEquals(ModelOperationState.READY, coordinator.state());
        assertEquals("m0", coordinator.loadedModelId());
    }

    @Test
    public void deleteOtherModelWhileReadyRestoresReadyAndRejectsLoadedModel() {
        loadReady("m0");
        ModelOperationCoordinator.Grant selfDel = coordinator.beginDelete("m0");
        assertFalse(selfDel.ok);
        assertEquals(ModelErrorCodes.MODEL_IN_USE, selfDel.code);

        ModelOperationCoordinator.Grant otherDel = coordinator.beginDelete("m1");
        assertTrue(otherDel.ok);
        assertEquals(ModelOperationState.DELETING, coordinator.state());
        assertTrue(coordinator.completeSimple(otherDel.operationId, "deleted"));
        assertEquals(ModelOperationState.READY, coordinator.state());
        assertEquals("m0", coordinator.loadedModelId());
    }

    @Test
    public void importAndVerifyWhileReadyRestoreReadyOnCompleteAndFail() {
        loadReady("m0");
        ModelOperationCoordinator.Grant imp = coordinator.beginImport("m1");
        assertTrue(imp.ok);
        assertEquals(ModelOperationState.IMPORTING, coordinator.state());
        assertTrue(coordinator.failOperation(imp.operationId, ModelErrorCodes.MODEL_IMPORT_FAILED, "fail"));
        assertEquals(ModelOperationState.READY, coordinator.state());

        ModelOperationCoordinator.Grant verify = coordinator.beginVerify("m1");
        assertTrue(verify.ok);
        assertEquals(ModelOperationState.VERIFYING_DOWNLOAD, coordinator.state());
        assertTrue(coordinator.completeSimple(verify.operationId, "verified"));
        assertEquals(ModelOperationState.READY, coordinator.state());

        ModelOperationCoordinator.Grant gen = coordinator.beginGenerate("m0");
        assertTrue(gen.ok);
    }

    @Test
    public void unloadWhileFileOperationRunningIsRejected() {
        loadReady("m0");
        ModelOperationCoordinator.Grant dl = coordinator.beginDownload("m1");
        assertTrue(dl.ok);
        ModelOperationCoordinator.Grant unload = coordinator.beginUnload();
        assertFalse(unload.ok);
        assertEquals(ModelErrorCodes.BUSY, unload.code);
        assertTrue(coordinator.completeSimple(dl.operationId, "download-paused"));
        assertEquals(ModelOperationState.READY, coordinator.state());
    }
}
