/**
 * HiDock Device Identifiers
 * 
 * Supported HiDock device vendor and product IDs for WebUSB connection.
 */

/** Vendor IDs for HiDock devices */
export const VENDOR_IDS = {
    /** Actions Micro (common HiDock chipset) */
    ACTIONS_MICRO: 4310,    // 0x10D6
    /** HiDock branded devices */
    HIDOCK: 14471           // 0x3887
};

/** Product IDs for different HiDock device series */
export const PRODUCT_IDS = {
    /** HiDock H1 Series (Docking Station with Audio) */
    H1_SERIES: [45068, 45069, 45070],  // 0xB00C, 0xB00D, 0xB00E
    /** HiDock P1 Series (Portable Recorder) */
    P1_SERIES: [256, 257, 258, 259],   // 0x0100 - 0x0103
    /** Special/Development devices */
    SPECIAL: [8256, 576]               // 0x2040, 0x0240
};

/**
 * WebUSB filter configuration for navigator.usb.requestDevice()
 * @type {Array<{vendorId: number, productId: number}>}
 */
export const USB_FILTERS = [
    // H1 Series (Actions Micro)
    { vendorId: VENDOR_IDS.ACTIONS_MICRO, productId: 45068 },
    { vendorId: VENDOR_IDS.ACTIONS_MICRO, productId: 45069 },
    { vendorId: VENDOR_IDS.ACTIONS_MICRO, productId: 45070 },
    // P1 Series (HiDock)
    { vendorId: VENDOR_IDS.HIDOCK, productId: 256 },
    { vendorId: VENDOR_IDS.HIDOCK, productId: 257 },
    { vendorId: VENDOR_IDS.HIDOCK, productId: 258 },
    { vendorId: VENDOR_IDS.HIDOCK, productId: 259 },
    { vendorId: VENDOR_IDS.HIDOCK, productId: 576 }
];

/**
 * Check if a device is a supported HiDock device
 * @param {number} vendorId - USB Vendor ID
 * @param {number} productId - USB Product ID
 * @returns {boolean}
 */
export function isSupportedDevice(vendorId, productId) {
    return USB_FILTERS.some(
        filter => filter.vendorId === vendorId && filter.productId === productId
    );
}
