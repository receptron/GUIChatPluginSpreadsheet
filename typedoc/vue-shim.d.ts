// TypeDoc compiles with plain TypeScript, which cannot read a single-file component; vue-tsc, used by the build, can.
declare module "*.vue" {
  import type { DefineComponent } from "vue";
  const component: DefineComponent;
  export default component;
}
