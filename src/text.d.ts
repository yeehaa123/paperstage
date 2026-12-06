// Text imports: the stylesheet and the stage script travel as strings.
declare module "*.css" {
  const content: string;
  export default content;
}
declare module "*.boot.js" {
  const content: string;
  export default content;
}
