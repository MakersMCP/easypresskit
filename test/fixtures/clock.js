"use strict";

// Loaded with --require before the kit: the clock begins at CLOCK_NOW, in milliseconds.
const real = Date.now;
const began = real();
Date.now = () => Number(process.env.CLOCK_NOW) + real() - began;
