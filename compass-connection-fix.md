# MongoDB Compass Connection Fix

## Try these connection strings one by one:

### Option 1: With TLS bypass parameters
```
mongodb+srv://yash777881:Yash.kumar1%40@codingrn.nhguilv.mongodb.net/HackerWise?tls=true&tlsAllowInvalidCertificates=true
```

### Option 2: Standard SRV with retry writes
```
mongodb+srv://yash777881:Yash.kumar1%40@codingrn.nhguilv.mongodb.net/HackerWise?retryWrites=true&w=majority
```

### Option 3: With all SSL options disabled
```
mongodb+srv://yash777881:Yash.kumar1%40@codingrn.nhguilv.mongodb.net/HackerWise?ssl=false
```

### Option 4: Direct connection (not SRV)
Get this from MongoDB Atlas → Database → Connect → Drivers
You'll need the full cluster nodes connection string.

## Manual Connection Method:

1. Click "Advanced Connection Options" in Compass
2. Go to "TLS/SSL" tab
3. Select "Off" or "Unvalidated (insecure)"
4. Try connecting again

## Check MongoDB Atlas:

1. Go to: https://cloud.mongodb.com/
2. Login to your account
3. Click on "Network Access" (left sidebar)
4. Make sure your IP is whitelisted OR add 0.0.0.0/0 (allow from anywhere)
5. Check "Database Access" to ensure user has correct permissions

