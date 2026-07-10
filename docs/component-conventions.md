# Component Conventions

This document describes the conventions used by the shadcn/ui-based components in this project.

## Variants: `cva()` vs data-attributes + CSS selectors

### Use `cva()` when:

- The component has **multiple discrete visual variants** that change several style properties at once.
- The variant is part of the public API and consumers pass it as a prop.
- Examples:
  - `Button` uses `buttonVariants({ variant, size })` for `variant="default" | "destructive" | "outline" | ...` and `size="sm" | "default" | "lg"`.
  - `Badge` uses `badgeVariants({ variant })` for `variant="default" | "secondary" | "destructive" | "outline"`.

### Use data-attributes + CSS selectors when:

- The component needs **internal state styling** that is handled by Radix UI automatically.
- The styling depends on a single condition (state, inset, destructive emphasis) and is easier to express with a data attribute selector than a new `cva()` variant.
- Examples:
  - `DropdownMenuItem` uses `data-[variant=destructive]:...` for destructive items.
  - `SelectTrigger` uses `data-[placeholder]:...` for placeholder styling.
  - `DropdownMenuSubTrigger` uses `data-[state=open]:...` for open state styling.

## Label placement for `peer-*` classes

Components such as `Checkbox` and `Input` use Tailwind `peer-*` modifiers on their associated `Label`. For these modifiers to work:

- The `Label` must be a **sibling** of the control.
- The `Label` should be placed **immediately after** the control in the JSX order (or use Radix `Label` with the `peer` class on the control).
- Example:

  ```tsx
  <Checkbox id="terms" className="peer" />
  <Label htmlFor="terms">Accept terms</Label>
  ```

- The `Label` component itself includes `peer-disabled:cursor-not-allowed peer-disabled:opacity-50`, so it relies on the control carrying the `peer` class.

## CardAction placement

`CardAction` is designed to render an action button (or similar) at the top-right corner of a card header. For the two-column grid to activate:

- `CardAction` must be a **direct child** of `CardHeader`.
- `CardHeader` uses `has-data-[slot=card-action]:grid-cols-[1fr_auto]` to switch to a two-column layout only when a `CardAction` is present.
- Example:

  ```tsx
  <Card>
    <CardHeader>
      <CardTitle>Title</CardTitle>
      <CardDescription>Description</CardDescription>
      <CardAction>
        <Button variant="outline">Action</Button>
      </CardAction>
    </CardHeader>
  </Card>
  ```

## Toaster mount point

`Toaster` (from `components/ui/sonner.tsx`) renders the global toast notification container. To avoid duplicate containers and z-index conflicts:

- Mount `Toaster` **only once**, typically in the root layout (`app/layout.tsx`).
- Do not render `<Toaster />` inside individual pages, dialogs, or panels.
- The `Toaster` uses the `--z-toast` token so it stays above overlays, modals, dropdowns, and selects.
