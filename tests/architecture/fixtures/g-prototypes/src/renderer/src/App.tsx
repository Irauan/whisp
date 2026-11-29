// Breaks the rule: production code imports a prototype.
import { Panel } from '../../prototypes/m9/Panel'

export const App = () => Panel()
