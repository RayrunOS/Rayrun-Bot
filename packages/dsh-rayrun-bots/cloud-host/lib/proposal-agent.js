/**
 * Wrap a DSH agent call with cloud proposal handling.
 *
 * The host runs this after every agent turn: a valid `rayrun-approval` block
 * becomes a proposal, a delegated worker proposal is routed to the primary,
 * and `approvalDisabled` strips a block without writing a card. Keeping this
 * wrapper separate makes the suppression path testable without a live model.
 */
import { extractTurnProposal, writeProposal } from './proposal.mjs'

/**
 * @param {{
 *   dshAgent: { run: (input: object) => Promise<object> },
 *   root: string,
 *   machine?: string,
 *   log?: (event: string, data?: object) => void,
 * }} options
 */
export function createProposalAgent({ dshAgent, root, machine = '', log = () => {} } = {}) {
  if (typeof dshAgent?.run !== 'function') throw new TypeError('proposal agent needs a dsh agent.')
  if (typeof root !== 'string' || root === '') throw new TypeError('proposal agent needs a state root.')

  return async (input) => {
    const result = await dshAgent.run(input)
    const suppressed = input.approvalDisabled === true
    const parsed = extractTurnProposal(result.text, {
      botId: input.botId,
      approvalBotId: input.approvalBotId,
      defaultMachine: machine,
      origin: input.origin === 'routine' ? 'background' : 'chat',
      suppress: suppressed,
      sourceBotName: input.sourceBotName,
    })
    let proposalWritten = false
    if (parsed.proposal && suppressed) {
      log('proposal-suppressed', { botId: input.botId, proposalId: parsed.proposal.id })
    } else if (parsed.proposal) {
      try {
        writeProposal(root, parsed.approval.botId, parsed.proposal)
        proposalWritten = true
        log('proposal', { botId: parsed.approval.botId, proposalId: parsed.proposal.id })
      } catch (error) {
        log('proposal-failed', {
          botId: parsed.approval.botId,
          message: String(error?.message ?? error).slice(0, 200),
        })
      }
    } else if (parsed.error) {
      log('proposal-invalid', { botId: input.botId, message: String(parsed.error).slice(0, 200) })
    }
    return {
      ...result,
      text: parsed.text,
      ...(proposalWritten && parsed.approval?.delegated ? { approval: parsed.approval } : {}),
    }
  }
}
