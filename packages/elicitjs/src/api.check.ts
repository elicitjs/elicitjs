// The compiler's proof that the library does what api.ts declares. Never imported or
// published: a factory that drifts from its declaration is an error in this file.
import * as library from './index.ts';
import type * as Api from './api.ts';

// Every declared export exists, and each has its declared type.
library satisfies Record<keyof typeof Api, unknown>;
library.ui satisfies typeof Api.ui;
library.Elicit satisfies typeof Api.Elicit;
library.edit satisfies typeof Api.edit;
library.plot satisfies typeof Api.plot;
library.elements satisfies typeof Api.elements;
library.constraints satisfies typeof Api.constraints;
library.guides satisfies typeof Api.guides;
library.layout satisfies typeof Api.layout;
library.authoring satisfies typeof Api.authoring;
library.widgets satisfies typeof Api.widgets;
library.format satisfies typeof Api.format;
library.looks satisfies typeof Api.looks;
library.D3Renderer satisfies typeof Api.D3Renderer;
library.CanvasRenderer satisfies typeof Api.CanvasRenderer;
library.themes satisfies typeof Api.themes;
library.setTheme satisfies typeof Api.setTheme;
library.resolveTheme satisfies typeof Api.resolveTheme;
library.DEFAULT_THEME satisfies typeof Api.DEFAULT_THEME;
library.setWarnings satisfies typeof Api.setWarnings;
library.onWarning satisfies typeof Api.onWarning;
library.compile satisfies typeof Api.compile;
library.registerFunction satisfies typeof Api.registerFunction;
library.recorder satisfies typeof Api.recorder;
