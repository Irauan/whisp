// Allowed: a prototype imports production code, the dev route and its own files.
import { Button } from '../../renderer/src/components/Button'
import { fakeBridge } from '../../renderer/src/dev/fake-bridge'
import { label } from './label'

export const Panel = () => [Button, fakeBridge, label]
