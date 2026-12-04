// Cloud Functions of the NoisySource projects (noisysource-dev,
// noisysource-prod): the private tools' backend, plus the two functions the
// public can reach: atlasGate (Atlas's voice on noisysource.com,
// website/atlasGate.ts) and platformCreateBooking (the KidClub platform,
// platform/callables.ts, shut until the owner switches it on). KidClub's functions are the
// repo-root /functions codebase, in KidClub's projects.
import "./options"; // must stay the first import: see options.ts
import * as admin from "firebase-admin";

admin.initializeApp();

export { legrandGetHome, legrandGetStatus, legrandSetState } from "./domotics/legrand";
export { tuyaGetDevices, tuyaSetState } from "./domotics/tuya";
export { domoticsWarmBy } from "./domotics/warmBy";
export { domoticsEnergyBill } from "./domotics/energyBillCallable";
export { teslaAuthStart, teslaAuthFinish, teslaRegisterPartner, teslaVehicles, teslaCharging, teslaCommand, teslaReadHourly } from "./domotics/tesla";
export { kanbanList, kanbanGet, kanbanCreate, kanbanUpdate, kanbanComment } from "./tasks/callables";
export { kanbanPrs, kanbanMergePr, kanbanSetGithubToken, kanbanGithubInfo } from "./tasks/github";
export { atlasGate } from "./website/atlasGate";
export { platformCreateBooking } from "./platform/callables";
