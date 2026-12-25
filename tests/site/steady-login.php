<?php
// Test site only (mu-plugin): wp-login.php moves the cursor to the username box 200 ms after it
// loads. On a slow machine that lands while a browser test fills in the password, which then goes
// into the username box: the sign-in fails and the suite stops later, somewhere unrelated.
add_filter( 'enable_login_autofocus', '__return_false' );
