# Options: trends, places and ideas

Each answer shape below lists candidates to weigh. A candidate names what to start from, what it suits, and where it misleads. Choose by what the answer holds: a shape over time, a point or an area in space, or parts and the links between them.

## A trend over time

- A line the person draws: `line.draw`, `example:marks/line/draw-then-reshape`. Drawing a prediction before seeing the data improves recall of the data (Kim, Reinecke and Hullman 2017). The stroke keeps the shape of the trend, and each value along it is rough. To draw beside a known record, seed the record's rows and lock them with `lock`.
- A bar or a point for each period, dragged: `example:editing/existence/actuals-forecast`, with the known periods locked. Each period gets a precise value, and the seed of each bar anchors its answer.
- A straight trend: `trend` with `trend.intercept` and `trend.slope`, and `trendBand` for how sure, `example:marks/trend/a-band-around-the-line`. The answer is a level, a slope and a spread. A straight line cannot show a bend or a turn.
- A band around a series, which the person shapes by dragging its two edges: `example:marks/area/an-editable-confidence-band`. The band gives how sure for each period.
- How two quantities relate, and how sure: the `lineCone` widget.

## Places and areas

- Pins on a map: `geoPoint` with `geo.create` and `geo.move` over `geoTile`, `example:marks/geo/pins-on-openstreetmap`. Markers on a map are the usual answer in public participation GIS (Brown and Kyttä 2014). A pin marks a point when the person may mean an area, so ask for an area when the answer has edges.
- A region drawn and reshaped: `geoPolygon`, `example:marks/geo/shapes/a-region-you-can-reshape`. A region keeps the answer's edges. Drawing a region takes more effort than a pin, above all on a phone.
- Known areas clicked through categories: `cycle` on a `geoPolygon` fill, `example:marks/geo/shapes/cycle-fill-on-selected-local-areas`. The answers compare across people, and the answer can only follow the areas you drew.
- A route: `example:marks/geo/shapes/draw-a-path-across-vancouver`.
- Places on a picture or a floor plan: `guides.image`, `example:guides/rules/a-floor-plan-to-place-things-on`.

## Ideas and how they connect

- Concepts joined by labelled links: the `conceptMap` widget (Novak and Gowin 1984).
- Causes and effects, each link marked + or −: the `causalMap` widget (Axelrod 1976). To weigh each factor as well, draw a bar chart over the same nodes table (`elicitjs_docs("dataset")`).
- A claim and the reasons that support it (Toulmin 1958): `example:marks/network/argument-map`.
- A mind map, ideas under one topic: `example:marks/network/layouts/network-tree`.
- Free ideas on notes, linked later or not at all: the `whiteboard` widget, or `sticker` notes, `example:marks/sticker/sticky-notes`. The notes impose no structure, so you read the structure out of the answer afterwards.
- Cards sorted into groups: the `cardSort` widget.

A diagram asks the person to build. Seed only the nodes the person named, or none. Write a diagram from marks with [diagrams.md](diagrams.md).
