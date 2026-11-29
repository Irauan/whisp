// Breaks the rule: production code imports the dev-only route.
import { fakeBridge } from '../renderer/src/dev/fake-bridge'

export const bridge = fakeBridge
