//uhn.runtime.ts
import { AppLogger, runBackgroundTask } from "@uxp/bff-common";
import { initBlueprintResourceDispatcher } from "./dispatchers/blueprint-resource.dispatcher";
import { initBlueprintLocationDispatcher } from "./dispatchers/blueprint-location.dispatcher";
import { initBlueprintSceneDispatcher } from "./dispatchers/blueprint-scene.dispatcher";
import { initBlueprintScheduleDispatcher } from "./dispatchers/blueprint-schedule.dispatcher";
import { initRuleDispatcher } from "./dispatchers/rule.dispatcher";
import { initBlueprintViewDispatcher } from "./dispatchers/blueprint-view.dispatcher";
import { initActionEventDispatcher } from "./dispatchers/action-event.dispatcher";
import { initMuteEventDispatcher } from "./dispatchers/mute-event.dispatcher";
import { initRuleActionDispatcher } from "./dispatchers/rule-action.dispatcher";
import { initStateRuntimeDispatcher } from "./dispatchers/state-runtime.dispatcher";
import { initTopicTraceDispatcher } from "./dispatchers/topic-trace.dispatcher";
import { initDeviceAvailabilityDispatcher } from "./dispatchers/device-availability.dispatcher";
import { initUhnHealthDispatcher } from "./dispatchers/uhn-health.dispatcher";
import { blueprintService } from "./services/blueprint.service";
import { debugAutoOffService } from "./services/debug-auto-off.service";
import { userScheduleService } from "./services/user-schedule.service";
const { AppDataSource } = require("./db/typeorm.config");

/* ============================================================================
 *  RUNTIME BOOTSTRAP (singleton side effects)
 *  Importing these registers listeners, background loops, and subscriptions.
 * ========================================================================== */
import { deviceAvailabilityService } from "./services/device-availability.service";
import { initElectricityPriceDispatcher } from "./dispatchers/electricity-price.dispatcher";
import { initRuntimeOverviewDispatcher } from "./dispatchers/runtime-overview.dispatcher";
import { initUhnSystemDispatcher } from "./dispatchers/uhn-system.dispatcher";
import "./services/blueprint-resource.service";
import "./services/blueprint-location.service";
import "./services/blueprint-scene.service";
import "./services/blueprint-schedule.service";
import "./services/blueprint-view.service";
import "./services/blueprint-runtime-supervisor.service";
import "./services/blueprint.service";
import "./services/command-edge.service";
import "./services/mqtt.service";
import "./services/physical-catalog.service";
import "./services/rule-runtime-process.service";
import "./services/state-physical.service";
import "./services/state-runtime.service";
import "./services/state-signal.service";
import "./services/subscription.service";
import "./services/master-key.service";
import "./services/edge-blueprint-sync.service";
import "./services/edge-identity.service";
import "./services/runtime-overview.service";
import { systemConfigService } from "./services/system-config.service";
import "./services/uhn-health.service";
import "./services/device-availability.service";
import "./services/schedule-timer.service";
import "./services/schedule-execution.service";
import "./services/schedule-orchestrator.service";
import "./services/system-command-edge.service";
import { electricityPriceService } from "./services/electricity-price.service";

export async function startUhnRuntime() {
    // Dispatchers MUST be initialized before any runtime events can fire.
    // They register event listeners on singleton services (stateRuntimeService,
    // blueprintRuntimeSupervisorService, etc.). If the runtime starts first,
    // events like ruleRuntimeReady and runtimeStatesChanged fire before
    // listeners exist, causing the rule runtime to never receive state.
    setupWebDispatchers();
    debugAutoOffService.start(); // before ensureExists emits the stored mode
    await runStartupBackgroundTasks();
}

async function runStartupBackgroundTasks() {

    // Availability messages wait for the stored records, so load them first
    await deviceAvailabilityService.start();

    try {
        await runBackgroundTask(AppDataSource, async () => {
            await systemConfigService.ensureExists();
            await blueprintService.initializeRuntimeFromState();
        })
    } catch (error) {
        AppLogger.error({
            message: `Failed to start blueprint runtime service:`,
            error,
        });
    }

    userScheduleService.startCleanupSchedule();
    electricityPriceService.start();
}

const setupWebDispatchers = () => {

    // Initialize dispatchers
    initTopicTraceDispatcher();
    initBlueprintResourceDispatcher();
    initBlueprintViewDispatcher();
    initBlueprintLocationDispatcher();
    initBlueprintSceneDispatcher();
    initBlueprintScheduleDispatcher();
    initStateRuntimeDispatcher();
    initRuleActionDispatcher();
    initMuteEventDispatcher();
    initActionEventDispatcher();
    initUhnHealthDispatcher();
    initDeviceAvailabilityDispatcher();
    initUhnSystemDispatcher();
    initRuntimeOverviewDispatcher();
    initRuleDispatcher();
    initElectricityPriceDispatcher();
};

