# Notice

This directory is a vendored copy of [meniscus](https://github.com/univers42/meniscus), liquid
glass as one shared, spring-driven optical field, at commit `3a23ac0`. Only its framework-free
core is here: upstream's `src/core` (without `drag.ts`) and `src/optics`, as `core/` and
`optics/`. The React layer, the components and the stylesheets are not.

The copy is ported to this repository's TypeScript settings and style (strict index access,
exact optional properties, erasable syntax only, Prettier), which changes how the code is
written and not what it does. The `*.test.ts` files beside the modules are upstream's unit
tests for these modules (`field`, `flow`, `loop`, `morph`, `press`, `select`, `shadow`,
`stretch`), ported, and this copy's own for the changes below. `testing/fakeDom.ts` is theirs
alone: the app never imports it.

## What this copy changes

On top of `meniscus@3a23ac0`:

- **`optics/portal.ts`**: one optical layer a root. `attach(name, root?)` puts the layer inside
  `root`, absolute, so the glass sits in the host's own stacking order
  (`z-index: var(--meniscus-layer, 10)`); with no root it is fixed on the body, as upstream.
  `origin(host)` is the layer's corner on the viewport, `region()` compares the fields of one
  layer, and `detach()` cleans up that layer only.
- **`core/container.ts`**: `Registry.mount(backend, name, root?)` hands the root on, each frame
  carries `options.tone`, and a scroll measures the shapes again only when what scrolled holds
  one of them (`carried`).
- **`core/types.ts`**: `Material` gains `density` (how opaque the tint is, 0 to 1) and `frost`
  (the blur, in CSS pixels); `ContainerOptions` and `Frame` gain `tone`, `"light"` or `"dark"`.
- **`core/morph.ts`**: `read()` carries `density` and `frost` into the surface.
- **`optics/pass.ts`**: a field is placed from `origin(host)`, and a change of `tone`, `density`
  or `frost` is a new fit.
- **`optics/material.ts`**: the scatter and the veil are the shape's `frost` and `density` when
  it says them; `contour()` and `paint(…, light)` draw a fine dark line at the rim on a light
  ground.
- **`optics/raster.ts`**: two grids. The mask and the overlay are sampled at up to
  `min(2, devicePixelRatio)` a CSS pixel under a budget of 140000 samples. The displacement map
  has a coarse grid of its own, 12000 samples and at most one a CSS pixel, is not multiplied
  by coverage, and is carried a cell and a half past the rim so that stretching it never fades
  the bend at the edge. The compositor takes the map in again on every frame the backdrop
  changes, at a cost that follows its size.
- **`optics/select.ts`**: `bends(ua)`, which `selectBackend` uses.

## Attribution

meniscus is MIT licensed (`LICENSE`). It adapts small blocks from three MIT projects. Each block
carries a `/*! MIT · Copyright … */` header naming its holder and source commit; the full upstream
licenses are in `licenses/`.

| File here                                  | Block                             | Source                                     | Holder                |
| ------------------------------------------ | --------------------------------- | ------------------------------------------ | --------------------- |
| `core/spring.ts`, `stepSpring`, `approach` | damped spring step                | liquid-glass `4fe6b2c`, `engine.ts`        | Bilal Abdullah Gürşen |
| `core/field.ts`, `smin`                    | smooth union                      | liquid-glass-js `c8775f6`, `group-map.ts`  | Amir Abushanab        |
| `core/field.ts`, `corner`                  | continuous-curvature corner       | glisse `91ea5e9`, `internal/lens.ts`       | Kelvin Zhang          |
| `optics/live/bezel.ts`, `profile`, `bend`  | squircle bezel refraction profile | glisse `91ea5e9`, `internal/refraction.ts` | Kelvin Zhang          |
| `optics/material.ts`, `rim`                | rim light                         | glisse `91ea5e9`, `internal/refraction.ts` | Kelvin Zhang          |

Upstreams:

- liquid-glass — https://github.com/bilalgursen/liquid-glass
- glisse — https://github.com/0kzh/glisse
- liquid-glass-js — https://github.com/Amir-Abushanab/liquid-glass-js

Everything else here (container, morph, field union, the optics backends) is original to
meniscus.
