// Allowed: the dev route imports production code and its own files.
import { Button } from '../components/Button'
import { fakeBridge } from './fake-bridge'

export const host = [Button, fakeBridge]
