export type ButtonVariant = 'default' | 'primary';
export interface ButtonProps {
	variant?: ButtonVariant;
	disabled?: boolean;
	label?: string;
}
