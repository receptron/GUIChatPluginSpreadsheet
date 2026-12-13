# Using the engine

The package's entry points, and the calculation engine used without the plugin.

## Package Exports

| Export                                                 | Description                                                                         |
| ------------------------------------------------------ | ----------------------------------------------------------------------------------- |
| `@gui-chat-plugin/spreadsheet`                         | Core (framework-agnostic)                                                           |
| `@gui-chat-plugin/spreadsheet/core`                    | The same core, by its own path                                                      |
| `@gui-chat-plugin/spreadsheet/vue`                     | Vue implementation with UI components                                               |
| `@gui-chat-plugin/spreadsheet/engine`                  | The calculation engine alone (no Vue): `agentcalc`                                  |
| `@gui-chat-plugin/spreadsheet/engine/custom-functions` | A workbook's own JavaScript functions, run in QuickJS: `agentcalc/custom-functions` |
| `@gui-chat-plugin/spreadsheet/style.css`               | Tailwind CSS styles                                                                 |

`./engine` and `./engine/custom-functions` re-export the [agentcalc](https://github.com/receptron/agentcalc) package's `agentcalc` and `agentcalc/custom-functions` entries, so code that imports them keeps working. A project that uses only the engine can depend on `agentcalc` directly.

A host whose own guidance lists the functions a formula may call can check that list against the engine: `registeredFunctionsByCategory()` (from `./core`) returns each category's function names, sorted, and `isRegisteredFunction(name)` tells whether a name is one of them, in any case.

## Using the engine on its own

See agentcalc's [README](https://github.com/receptron/agentcalc#readme) and [Using the engine](https://github.com/receptron/agentcalc/blob/main/docs/engine.md). Every function a formula may call is listed in its [functions page](https://github.com/receptron/agentcalc/blob/main/docs/functions.md), and its public API in its [API report](https://github.com/receptron/agentcalc/blob/main/docs/engine.api.md).
