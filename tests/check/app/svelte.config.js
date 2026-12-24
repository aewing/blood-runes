export default {
	compilerOptions: {
		warningFilter: (warning) => !warning.code.startsWith('a11y_') || warning.code === 'a11y_missing_attribute'
	}
};
