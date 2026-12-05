<script lang="ts">
  /** `svg` is markup from `icons.ts`, never user input. */
  let { svg }: { svg: string } = $props();
</script>

<span class="icon" aria-hidden="true">
  <!-- eslint-disable-next-line svelte/no-at-html-tags -->
  {@html svg}
</span>

<style>
  /* Sized by the surrounding text and coloured like it. */
  .icon {
    display: inline-flex;
    line-height: 1;
  }

  .icon :global(svg) {
    width: 1em;
    height: 1em;
    fill: currentColor;
  }
</style>
