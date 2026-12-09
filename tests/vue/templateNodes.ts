// The template AST types, taken from what vue/compiler-sfc's parse answers: the package does not
// re-export them, and @vue/compiler-core is not a dependency of this one.
import type { SFCTemplateBlock } from "vue/compiler-sfc";

export type TemplateChildNode = NonNullable<SFCTemplateBlock["ast"]>["children"][number];
export type ElementNode = Extract<TemplateChildNode, { tag: string }>;
type ElementProp = ElementNode["props"][number];
export type DirectiveNode = Extract<ElementProp, { modifiers: unknown }>;
export type AttributeNode = Exclude<ElementProp, DirectiveNode>;
