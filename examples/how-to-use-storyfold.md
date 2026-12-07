---
title: How to use Storyfold
stage: night
description: A storyfold is a markdown outline that plays like a stage. This one shows how to write one, a move per screen.
---

# How to use Storyfold

Write an outline in _markdown_. It plays like a stage.

## Every heading is a screen

<!-- .place: left -->

```md
## Every heading is a screen

What you write under it is
its first layer.
```

<!-- .place: right beat="1" -->

A `##` heading starts a screen. Its text comes on as one layer. Press → to go on.

## Words have a place

<!-- .place: top-left -->

```md
<!-- .place: right -->
```

<!-- .place: left beat="1" -->

From the left.

<!-- .place: right beat="2" -->

From the right.

<!-- .place: bottom beat="3" -->

Each layer slides in from the edge it is placed at: left, right, top, bottom, or the corners between them.

## A beat at a time

<!-- .place: top-left -->

```md
<!-- .place: center beat="1" -->
```

<!-- .place: center beat="1" -->

A beat holds a layer back

<!-- .place: center beat="2" -->

until the next press,

<!-- .place: center beat="3" -->

so an argument builds the way you speak it.

## Keep a layer in view

<!-- .place: top-left -->

```md
<!-- .place: left keep id="problem" -->
```

<!-- .place: left keep id="problem" -->

**The problem**, kept on stage.

<!-- .place: right beat="1" -->

A slide would wipe it away. Kept, it stays while the next screens answer it.

## Take it off

<!-- .place: top-left -->

```md
<!-- .remove: problem -->
```

<!-- .place: right -->

An answer arrives beside the problem.

<!-- .remove: problem beat="1" -->

<!-- .place: center beat="1" -->

Solved, the problem comes off, and the stage shows what stood behind it.

## Turn a screen over

<!-- .screen: role="counter" -->

<!-- .place: top-left -->

```md
<!-- .screen: role="counter" -->
<!-- .back -->
```

<!-- .place: center -->

The front states one side…

<!-- .back -->

<!-- .place: center -->

…and the back the other. Use it once or twice, for a real contrast.

## Detail behind a screen

<!-- .place: top-left -->

```md
### What sits behind
```

<!-- .place: center -->

A `###` heading under a screen holds its detail, opened only when someone asks. Open it from the bar below, or swipe up.

### What sits behind

The figures, the evidence and the long version. The same storyfold runs three minutes or thirty.

## Lines between ideas

<!-- .place: top-left -->

```md
<!-- .thread: from="yours" to="team" -->
```

<!-- .place: left keep id="yours" -->

Your notes

<!-- .place: right keep id="team" beat="1" -->

Your team's work

<!-- .thread: from="yours" to="team" beat="2" -->

## Your turn

<!-- .remove: yours -->

<!-- .remove: team -->

<!-- .place: center -->

[Write a storyfold →](/storyfold/new)

Paste your outline and watch it play. No account needed.
