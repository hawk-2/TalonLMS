import { Easing, type WithSpringConfig, type WithTimingConfig } from 'react-native-reanimated';

export const HEAVY: WithSpringConfig = { mass: 1.6, stiffness: 130, damping: 28 };
export const FIRM: WithSpringConfig = { mass: 1, stiffness: 260, damping: 30 };
export const DROP: WithSpringConfig = { mass: 2, stiffness: 210, damping: 34 };

export const DRIFT: WithTimingConfig = { duration: 1600, easing: Easing.inOut(Easing.quad) };

/** What every movement becomes when Reduce Motion is on. */
export const FADE: WithTimingConfig = { duration: 150, easing: Easing.quad };

export const STAGGER = 70;
