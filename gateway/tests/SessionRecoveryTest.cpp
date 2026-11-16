#include "gateway/GatewayProtocol.h"
#include "moonlight/control/HostSessionPolicy.h"
#include <iostream>
#include <stdexcept>
void require(bool value,const char* error){if(!value)throw std::runtime_error(error);}
int main(){try{
    using gateway::moonlight::hostSessionVerb;
    require(hostSessionVerb("7",7,true)=="resume","Recovery failed to resume the same app");
    require(hostSessionVerb("7",0,false)=="launch","Ordinary Play launch changed");
    require(hostSessionVerb("7",7,false)=="resume","Ordinary Play resume changed");
    for(const int running:{0,8}){bool rejected=false;try{(void)hostSessionVerb("7",running,true);}catch(const std::exception&){rejected=true;}
        require(rejected,"Recovery launched a closed or different game");}
    const auto request=nlohmann::json{{"version",1},{"type","resume-session"},{"appId","7"},
        {"video",{{"width",1920},{"height",1080},{"fps",60},{"codec","h264"},{"bitrateKbps",30000},{"hdr",false}}},
        {"audio",{{"channels",2}}}};
    const auto parsed=gateway::protocol::parseClientMessage(request.dump());
    const auto* resume=std::get_if<gateway::protocol::ResumeSessionRequest>(&parsed.payload);
    require(resume&&resume->appId=="7"&&resume->settings.width==1920,"Recovery request lost app/settings");
    require(gateway::protocol::makeCapabilities().at("sessionRecovery")=="resume-v1","Recovery capability missing");
    std::cout<<"Resume-only host policy and recovery protocol passed\n";
}catch(const std::exception& error){std::cerr<<error.what()<<'\n';return 1;}}
