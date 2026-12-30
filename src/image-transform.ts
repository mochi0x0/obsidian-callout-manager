const MIN_SCALE = 0.1;
const MAX_SCALE = 10;
const VISIBLE_MARGIN = 32;

export class ImageTransform {
	scale: number;
	rotation = 0;
	x = 0;
	y = 0;

	constructor(
		private readonly naturalWidth: number,
		private readonly naturalHeight: number,
		private width: number,
		private height: number,
	) {
		this.scale = this.fitScale();
	}

	zoom(factor: number, anchorX = 0, anchorY = 0) {
		if (!Number.isFinite(factor) || factor <= 0) return;
		const next = Math.min(MAX_SCALE, Math.max(Math.min(MIN_SCALE, this.fitScale()), this.scale * factor));
		const ratio = next / this.scale;
		this.x = anchorX - (anchorX - this.x) * ratio;
		this.y = anchorY - (anchorY - this.y) * ratio;
		this.scale = next;
		this.clamp();
	}

	pan(dx: number, dy: number) {
		this.x += dx;
		this.y += dy;
		this.clamp();
	}

	rotate(direction: 1 | -1) {
		const wasFit = Math.abs(this.scale - this.fitScale()) <= 1e-6;
		const previousX = this.x;
		const previousY = this.y;
		this.rotation = (this.rotation + direction * 90 + 360) % 360;
		if (wasFit) {
			this.scale = this.fitScale();
			this.x = 0;
			this.y = 0;
		} else {
			this.x = direction === 1 ? -previousY : previousY;
			this.y = direction === 1 ? previousX : -previousX;
		}
		this.clamp();
	}

	fit() {
		this.scale = this.fitScale();
		this.x = 0;
		this.y = 0;
	}

	reset() {
		this.rotation = 0;
		this.fit();
	}

	resize(width: number, height: number) {
		const wasFit = Math.abs(this.scale - this.fitScale()) <= 1e-6;
		this.width = Math.max(1, width);
		this.height = Math.max(1, height);
		if (wasFit) this.scale = this.fitScale();
		this.clamp();
	}

	toggle(anchorX = 0, anchorY = 0) {
		if (this.scale > this.fitScale() + 1e-6) this.fit();
		else this.zoom((this.fitScale() >= 1 ? 2 : 1) / this.scale, anchorX, anchorY);
	}

	original() {
		this.scale = 1;
		this.x = 0;
		this.y = 0;
		this.clamp();
	}

	private fitScale() {
		const rotated = this.rotation % 180 !== 0;
		const imageWidth = rotated ? this.naturalHeight : this.naturalWidth;
		const imageHeight = rotated ? this.naturalWidth : this.naturalHeight;
		return Math.min(1, this.width / imageWidth, this.height / imageHeight);
	}

	private clamp() {
		const rotated = this.rotation % 180 !== 0;
		const imageWidth = (rotated ? this.naturalHeight : this.naturalWidth) * this.scale;
		const imageHeight = (rotated ? this.naturalWidth : this.naturalHeight) * this.scale;
		const visibleWidth = Math.min(VISIBLE_MARGIN, imageWidth / 2);
		const visibleHeight = Math.min(VISIBLE_MARGIN, imageHeight / 2);
		const maxX = Math.max(0, (imageWidth + this.width) / 2 - visibleWidth);
		const maxY = Math.max(0, (imageHeight + this.height) / 2 - visibleHeight);
		this.x = Math.min(maxX, Math.max(-maxX, this.x));
		this.y = Math.min(maxY, Math.max(-maxY, this.y));
	}
}
