//test.js//

import IndicatorEngine from './src/intelligence/IndicatorEngine.js';

console.log(
    IndicatorEngine.suggest({
        volatility: 0.8,
        trendStrength: 0.7,
        noise: 0.2,
        volumeActivity: 0.6
    })
);
