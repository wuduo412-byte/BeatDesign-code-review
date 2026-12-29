export type AssetShapeSize = { w: number; h: number };

const MAX_ASSET_EDGE = 360;
const MIN_ASSET_EDGE = 8;

export const computeAdaptiveAssetSize = (
  naturalWidth: number,
  naturalHeight: number
): AssetShapeSize => {
  if (naturalWidth <= 0 || naturalHeight <= 0) {
    return { w: MAX_ASSET_EDGE, h: MAX_ASSET_EDGE };
  }

  const ratio = naturalWidth / naturalHeight;

  if (ratio >= 1) {
    return {
      w: MAX_ASSET_EDGE,
      h: Math.max(
        MIN_ASSET_EDGE,
        MAX_ASSET_EDGE / ratio
      ),
    };
  }

  return {
    w: Math.max(
      MIN_ASSET_EDGE,
      MAX_ASSET_EDGE * ratio
    ),
    h: MAX_ASSET_EDGE,
  };
};
