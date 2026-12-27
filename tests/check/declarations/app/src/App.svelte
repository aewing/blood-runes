<script lang="ts">
	import { Button } from '../../pkg/index.js';
	const okFlag: boolean = APP_FLAG;
	const badFlag: number = APP_FLAG;
</script>
<Button variant="primary" />
<Button variant="unknown" />
<p>{okFlag} {badFlag}</p>
