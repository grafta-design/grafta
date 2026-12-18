// Styles, variables and collections removed by delete_node on the open file,
// refused while anything not going with them uses them, in the words a file
// refuses them with.
import { bare } from "./nodes";
import { paintAliases, SEARCH_MS, variableIds } from "./find";

/** A local style, variable or collection named in a delete_node call. */
export interface Token {
  /** The id as grafta gives it: a style's own, a variable's or a collection's without its prefix. */
  shown: string;
  figmaId: string;
  remote: boolean;
  style?: BaseStyle;
  variable?: Variable;
  remove(): void;
}

/** How many users a refusal names, as on a file. */
const NAMED = 5;

const withPrefix = (prefix: string, id: string) => (id.startsWith(`${prefix}:`) ? id : `${prefix}:${id}`);

/** The style, variable or collection `id` names, with a collection's variables after it; none if it is a layer. */
export async function tokensFor(id: string): Promise<Token[] | undefined> {
  if (id.startsWith("S:")) {
    const style = await figma.getStyleByIdAsync(id);
    return style ? [{ shown: style.id, figmaId: style.id, remote: style.remote, style, remove: () => style.remove() }] : undefined;
  }
  if (await figma.getNodeByIdAsync(id).catch(() => null)) return undefined;
  const variable = await figma.variables.getVariableByIdAsync(withPrefix("VariableID", id)).catch(() => null);
  if (variable) return [variableToken(variable)];
  const collection = await figma.variables.getVariableCollectionByIdAsync(withPrefix("VariableCollectionId", id)).catch(() => null);
  if (!collection) return undefined;
  const variables: Token[] = [];
  for (const variableId of collection.variableIds) {
    const inside = await figma.variables.getVariableByIdAsync(variableId);
    if (inside) variables.push(variableToken(inside));
  }
  const own: Token = { shown: bare(collection.id), figmaId: collection.id, remote: collection.remote, remove: () => collection.remove() };
  return [own, ...variables];
}

function variableToken(variable: Variable): Token {
  return { shown: bare(variable.id), figmaId: variable.id, remote: variable.remote, variable, remove: () => variable.remove() };
}

const insideAny = (node: BaseNode, going: Set<string>): boolean => {
  for (let at: BaseNode | null = node; at; at = at.parent) if (going.has(at.id)) return true;
  return false;
};

/**
 * Refuses, naming who, when a layer, style or variable not going uses one of
 * the tokens. A variable's users are found by walking every page, since
 * Figma lists them for a style alone; a walk past its time is a refusal.
 */
export async function refuseInUse(tokens: Token[], layers: BaseNode[]): Promise<void> {
  const library = tokens.find((t) => t.remote);
  if (library) {
    throw new Error(`${library.shown} is from a library, not this file's own, so it is not removed here; detach it from the layers that use it with set_properties`);
  }
  const goingLayers = new Set(layers.map((n) => n.id));
  const goingTokens = new Set(tokens.map((t) => t.figmaId));
  const users: string[] = [];

  for (const token of tokens) {
    if (!token.style) continue;
    for (const consumer of await token.style.getStyleConsumersAsync()) {
      if (!insideAny(consumer.node, goingLayers)) users.push(`${consumer.node.id} (${consumer.fields.join(", ")})`);
    }
  }

  const variables = new Set(tokens.filter((t) => t.variable).map((t) => t.figmaId));
  if (variables.size) {
    const started = Date.now();
    for (const page of figma.root.children) {
      if (users.length >= NAMED) break;
      if (Date.now() - started > SEARCH_MS) {
        throw new Error(`${tokens[0].shown} was not deleted: the check for layers using it did not finish in ${SEARCH_MS / 1000} s on this file, and nothing is removed unchecked`);
      }
      await page.loadAsync();
      for (const node of page.findAll((n) => variableIds(n).some((id) => variables.has(id)))) {
        if (!insideAny(node, goingLayers)) users.push(`${node.id} (a bound variable)`);
      }
    }
    const styles: BaseStyle[] = [
      ...(await figma.getLocalPaintStylesAsync()),
      ...(await figma.getLocalTextStylesAsync()),
      ...(await figma.getLocalEffectStylesAsync()),
    ];
    for (const style of styles) {
      if (goingTokens.has(style.id)) continue;
      const bound = [
        ...("paints" in style ? (style as PaintStyle).paints.flatMap(paintAliases).map((a) => a.id) : []),
        ...Object.values((style as unknown as { boundVariables?: Record<string, unknown> }).boundVariables ?? {}).flatMap(aliasIds),
      ];
      if (bound.some((id) => variables.has(id))) users.push(`${style.id} (style ${style.name})`);
    }
    for (const other of await figma.variables.getLocalVariablesAsync()) {
      if (goingTokens.has(other.id)) continue;
      if (Object.values(other.valuesByMode).some((v) => isAlias(v) && variables.has(v.id))) users.push(`${bare(other.id)} (alias in ${other.name})`);
    }
  }

  if (users.length) {
    throw new Error(
      `${tokens[0].shown} cannot be deleted: other nodes point at it or at something inside it, and would break. For example: ${users.slice(0, NAMED).join(", ")}. Delete or change those first`,
    );
  }
}

const isAlias = (value: unknown): value is VariableAlias =>
  typeof value === "object" && value !== null && (value as { type?: unknown }).type === "VARIABLE_ALIAS";

const aliasIds = (value: unknown): string[] =>
  Array.isArray(value) ? value.flatMap(aliasIds) : isAlias(value) ? [value.id] : [];
