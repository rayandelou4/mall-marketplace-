declare module "country-list" {
  export function getData(): Array<{ code: string; name: string }>;
  export function getNames(): string[];
  export function getCodes(): string[];
  export function getCode(name: string): string | undefined;
  export function getName(code: string): string | undefined;
}
