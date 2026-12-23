/** The build puts .svg files into the script as text (see build.mjs). */
declare module '*.svg' {
  const markup: string;
  export default markup;
}
