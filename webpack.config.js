/**
 * @wordpress/scripts' webpack setup, plus named chunks for the parts of the app that
 * load on demand (portal, template gallery, QR code, bookmark import, big blocks).
 * The address the chunks load from is set at run time in src/public-path.js.
 */
const defaultConfig = require( '@wordpress/scripts/config/webpack.config' );

module.exports = {
	...defaultConfig,
	output: {
		...defaultConfig.output,
		chunkFilename: '[name].[contenthash:8].js',
	},
};
