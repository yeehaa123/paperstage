// Optional, printed sets. Each is scoped to a single player so a shelf of
// previews can mix sets, including two with the same underlying stage.
import controls from "./sets/controls.css" with { type: "text" };
import captions from "./sets/captions.css" with { type: "text" };
import playbill from "./sets/playbill.css" with { type: "text" };
import observatory from "./sets/observatory.css" with { type: "text" };
import neighborhood from "./sets/neighborhood.css" with { type: "text" };
import engraving from "./sets/engraving.css" with { type: "text" };
import rooftop from "./sets/rooftop.css" with { type: "text" };
import grove from "./sets/grove.css" with { type: "text" };
import diagram from "./sets/diagram.css" with { type: "text" };

const sets: Readonly<Record<string, string>> = {
  playbill,
  observatory,
  neighborhood,
  engraving: captions + engraving,
  rooftop: captions + rooftop,
  grove: captions + grove,
  diagram: captions + diagram,
};

export function setStyle(name?: string): string {
  if (!name || !Object.hasOwn(sets, name)) return "";
  return `\n@media screen {\n${controls}\n${sets[name]}\n}`;
}
