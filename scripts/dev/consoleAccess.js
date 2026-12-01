const consoleMethods = [
  "assert",
  "clear",
  "count",
  "countReset",
  "debug",
  "dir",
  "dirxml",
  "error",
  "group",
  "groupCollapsed",
  "groupEnd",
  "info",
  "log",
  "profile",
  "profileEnd",
  "table",
  "time",
  "timeEnd",
  "timeLog",
  "trace",
  "warn",
];
const originalConsoleMethods = new Map(
  consoleMethods
    .filter((method) => typeof console[method] === "function")
    .map((method) => [method, console[method].bind(console)])
);

export function setConsoleAdminMode(isAdmin) {
  originalConsoleMethods.forEach((originalMethod, method) => {
    console[method] = isAdmin ? originalMethod : () => {};
  });
}

setConsoleAdminMode(false);
