/**
 * Logic layer — Plan → Act → Check agent pipeline.
 * Presentation (API) imports from here instead of lib/csp-engine / lib/agentSchema.
 */
export { applyDynamicConstraintSafely } from "../lib/csp-engine";
export {
  AgentConstraintSchema,
  parseAgentPrompt,
  type AgentConstraint,
} from "../lib/agentSchema";
