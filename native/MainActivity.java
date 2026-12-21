package ir.baridsoft.urgentcases;

import android.os.Bundle;
import com.getcapacitor.BridgeActivity;

public class MainActivity extends BridgeActivity {
    @Override
    public void onCreate(Bundle savedInstanceState) {
        registerPlugin(CrmHttpPlugin.class);
        super.onCreate(savedInstanceState);
    }
}
