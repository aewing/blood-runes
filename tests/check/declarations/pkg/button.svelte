<script lang="ts">
let { variant = 'default', disabled, label } = $props();
</script>
<img src="x" />
<button {disabled} data-variant={variant}>{label}</button>
