/**
 * Registry-ready tool definitions.
 * @module cpce-library/toolkit
 */

/**
 * Build the definition shape the tool registry expects.
 *
 * The published `defineTool` helper compiles a small author DSL into raw JSON
 * Schema before registration; a linked local bundle cannot resolve that package,
 * so this reproduces exactly the same output: the parameter map becomes an
 * object schema with a hoisted `required` array, and the output schema passes
 * through as raw JSON Schema.
 *
 * @param spec - name, description, parameter map, output, and execute.
 * @returns the registry-ready tool definition.
 */
export function defineTool(spec) {
  const { parameters, output, ...rest } = spec
  const properties = {}
  const required = []
  for (const [key, node] of Object.entries(parameters)) {
    const { required: isRequired, ...value } = node
    properties[key] = value
    if (isRequired === true) required.push(key)
  }
  return {
    ...rest,
    parameters: {
      type: 'object',
      properties,
      ...(required.length > 0 ? { required } : {}),
    },
    output: {
      schema: output.schema,
      render: output.render,
    },
  }
}

/** Output contract shared by every tool here: one rendered text block. */
export function textOutput() {
  return {
    schema: {
      type: 'object',
      additionalProperties: false,
      properties: { text: { type: 'string' } },
      required: ['text'],
    },
    render: (_args, value) => [{ type: 'text', text: value.text }],
  }
}
