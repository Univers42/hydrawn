let serial = 0;

function svg<K extends keyof SVGElementTagNameMap>(tag: K, attributes: Record<string, string>) {
  const element = document.createElementNS("http://www.w3.org/2000/svg", tag);
  for (const [key, value] of Object.entries(attributes)) element.setAttribute(key, value);
  return element;
}

export function lens(host: HTMLElement) {
  const id = "meniscus-lens-" + ++serial;
  const root = svg("svg", { width: "0", height: "0" });
  const box = { x: "0", y: "0", width: "100%", height: "100%" };
  const filter = svg("filter", { id, ...box, "color-interpolation-filters": "sRGB" });
  const map = svg("feImage", { ...box, preserveAspectRatio: "none", result: "field" });
  const displacement = svg("feDisplacementMap", {
    in: "SourceGraphic",
    in2: "field",
    xChannelSelector: "R",
    yChannelSelector: "G",
    scale: "0",
  });
  filter.append(map, displacement);
  root.append(filter);
  host.append(root);
  return {
    url: 'url("#' + id + '")',
    fit: (source: string) => map.setAttribute("href", source),
    scale: (value: number) => displacement.setAttribute("scale", String(value)),
  };
}
