// A fixture prototype for the tests of the prototype tooling (ADR 0019). A real prototype lives in
// src/prototypes/<milestone>/ on its prototype branch. This one renders the real app on the fake
// store, with the data of a first start: no profile, no session, no question.
import { App } from '../../../../../src/renderer/src/App'
import { definePrototype } from '../../../../../src/renderer/src/dev/fake-store'
import { listProfiles } from '../../../../../src/features/profiles/list/list.contract'
import { listQuestions } from '../../../../../src/features/repositories/list-questions/list-questions.contract'
import { setViewing } from '../../../../../src/features/sessions/set-viewing/set-viewing.contract'
import { ok } from '../../../../../src/building-blocks/result'

interface FixtureData {
  profiles: unknown[]
}

export default definePrototype<FixtureData>({
  data: { default: { profiles: [] } },
  contracts: {
    [listProfiles.name]: (_input, store) => ok({ profiles: store.data.profiles, currentId: null, notices: [] }),
    [listQuestions.name]: () => ok({ revision: 0, questions: [] }),
    [setViewing.name]: () => ok({})
  },
  App
})
