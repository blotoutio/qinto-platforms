import { register } from '@shopify/web-pixels-extension'

import { startPixel } from './start'

register((api) => startPixel(api, window))
